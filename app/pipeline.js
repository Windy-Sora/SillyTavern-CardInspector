import { deepPlan, deepAnalysis } from './insights.js';
import { decisionPlan, decisionAnalysis } from './decision.js';
import { isDecision } from '../domain/decision.js';
import { coveragePlan, coverageAnalysis } from './coverage.js';
import { deliberation } from './deliberation.js';
import { retainContext } from '../domain/context.js';
import { applyPolicy } from '../domain/policy.js';
import { dispatcher, execute } from './runner.js';
import { messages, decode, partition } from '../domain/protocol.js';
import { collect, mergeFacts, decisions, reviewReasons, reconcileReview } from '../domain/relations.js';
import { assess } from '../domain/assessment.js';

const limits = { quick: 6, standard: 12, hybrid: 12, intensive: 24, extreme: 48 };
export function analysisPlan(report, mode) {
    if (isDecision(mode)) return decisionPlan(report, mode);
    if (mode === 'focused') return deepPlan(report);
    if (mode === 'coverage') return coveragePlan(report);
    if (!Object.hasOwn(limits, mode)) throw Error('未知分析模式');
    const intensive = ['intensive', 'extreme'].includes(mode);
    const groups = partition(report.index, intensive);
    // Pack from the opposite end so long sources get different batch boundaries.
    const blind =
        mode === 'extreme'
            ? partition({ ...report.index, parts: [...report.index.parts].reverse() }, true)
            : [];
    const quick = mode === 'quick' && groups.length === 1;
    const hybrid = mode === 'hybrid';
    const max = limits[mode];
    const expected = intensive
        ? { extract: groups.length, blind: blind.length, support: 1, counter: 1, verdict: 1 }
        : null;
    const required = expected
        ? Object.values(expected).reduce((a, b) => a + b, 0)
        : groups.length + Number(!quick) + Number(hybrid);
    if (!groups.length || required > max) throw Error('没有有效文本或来源超出请求上限');
    const requests = Math.min(max, required + 1);
    return {
        mode,
        groups,
        intensive,
        blind,
        expected,
        quick,
        hybrid,
        required,
        requests,
        chars: requests * 36000,
        output: requests * 4096 + (hybrid || intensive ? 8192 : 0),
    };
}
function quickHits(items, index, parts, rules) {
    return items.flatMap((d) => {
        if (
            !Array.isArray(d?.refs) ||
            !Array.isArray(d.quotes) ||
            d.refs.length !== d.quotes.length ||
            d.refs.length > 32
        )
            throw Error('快速检查缺少引用');
        const groups = d.refs.map((part, i) => collect(index, parts, [{ part, quote: d.quotes[i] }]));
        if (groups.some((g) => g.length !== 1)) throw Error('重复来源需标准检查');
        const graph = mergeFacts(groups);
        return decisions([{ ...d, refs: graph.facts.map((f) => f.id) }], graph, rules);
    });
}

export async function analyze({
    report,
    rules,
    plan,
    route,
    signal,
    policy,
    progress = () => {},
    cache,
    checkpoint,
    beforeAttempt,
    parallel = 2,
    timeout = isDecision(plan.mode) || ['coverage', 'focused'].includes(plan.mode) ? 240000 : 90000,
}) {
    if (isDecision(plan.mode))
        return decisionAnalysis({ report, plan, route, rules, signal, policy, progress, timeout });
    if (plan.mode === 'focused' && plan.audit)
        return deepAnalysis({
            report,
            plan,
            route,
            rules,
            signal,
            policy,
            progress,
            timeout,
            checkpoint,
            beforeAttempt,
        });
    if (['coverage', 'focused'].includes(plan.mode))
        return coverageAnalysis({ report, plan, route, rules, signal, policy, progress, timeout });
    const { index } = report;
    const { send, usage, reuse, validated } = dispatcher({ plan, route, progress, timeout });
    const gaps = [...report.gaps];
    let reviewed = 0,
        reasons = [],
        hits = [];
    const store = plan.intensive
        ? cache?.open(
              route,
              report.sources.map(({ kind, id }) => [kind, id]),
          )
        : null;
    // Only validators for intermediate tasks participate in checkpointing.
    async function ask(stage, data, abort, validate) {
        const input = messages(stage, rules, data);
        const key = store && validate ? JSON.stringify([1, stage, input]) : null;
        const saved = key ? store.get(key) : undefined;
        const items = saved ?? decode(await send(stage, input, abort), stage);
        abort.throwIfAborted();
        if (!validate) return items;
        // Rebind even reused evidence to the current scan, never to old fragments.
        const result = validate(items);
        if (saved) reuse(stage);
        else if (key) store.put(key, items);
        validated(stage);
        return result;
    }
    function readers(groups, stage) {
        return groups.map((parts, i) => ({
            id: stage + i,
            deps: [],
            async run(_, abort) {
                const result = await ask(stage, { parts }, abort, (items) =>
                    plan.quick
                        ? quickHits(items, index, parts, rules)
                        : retainContext(index, parts, collect(index, parts, items)),
                );
                if (stage !== 'blind') reviewed += parts.length;
                return result;
            },
        }));
    }
    const tasks = [
        ...readers(plan.groups, plan.quick ? 'quick' : 'extract'),
        ...readers(plan.blind, 'blind'),
    ];
    if (!plan.quick) {
        tasks.push({ id: 'merge', deps: tasks.map((t) => t.id), run: mergeFacts });
        if (plan.intensive) tasks.push(...deliberation(ask, rules));
        else
            tasks.push({
                id: 'judge',
                deps: ['merge'],
                async run([graph], abort) {
                    const { evidence, people, context } = graph;
                    const initial = await ask('judge', { evidence, people, context }, abort);
                    hits = decisions(initial, graph, rules);
                    if (plan.hybrid) {
                        reasons = reviewReasons(index, graph, hits);
                        if (reasons.length) {
                            const final = await ask('review', { evidence, people, context }, abort);
                            hits = reconcileReview(hits, decisions(final, graph, rules));
                        }
                    }
                    return hits;
                },
            });
    }
    try {
        const results = await execute(tasks, signal, parallel);
        if (plan.intensive) validated('verdict');
        hits = results.get(plan.quick ? 'quick0' : 'judge');
    } catch (e) {
        signal.throwIfAborted();
        gaps.push(e.message);
    }
    // Private extension text stays local. Keep literal signals visible as unconfirmed.
    const local = report.hits.filter((h) => h.fragment.format).map((h) => ({ ...h, state: 'pending' }));
    hits = hits.concat(local);
    const result = assess({ hits, gaps, semantic: { total: index.parts.length, reviewed } });
    return applyPolicy({ ...result, reasons, usage, reviewed, expected: plan.expected }, policy);
}
