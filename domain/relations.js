import { readImpact } from './dimensions.js';
import { contextFor, reachability } from './context.js';
// Source-backed observations. Group only equal names within the same route;
// grouping is a lookup aid, not an assertion that homonyms identify one person.
export function collect(index, parts, items) {
    const byId = new Map(parts.map((p) => [p.part, p]));
    const facts = [];
    for (const item of items) {
        const part = byId.get(item?.part);
        if (!part) throw Error('事实引用了本批之外的片段');
        const spans = index.resolve(
            part.sources.map((s) => ({ ref: s.ref, part: item.part, quote: item.quote })),
        );
        for (const span of spans) {
            const { fragment, start, end, ref } = span;
            const text = fragment.text.slice(start, end);
            const field = fragment.path;
            const route =
                field.match(/\/(alternate_greetings|group_only_greetings)\/\d+$/)?.[0] ??
                (field === '/data/first_mes' ? 'first' : 'shared');
            const name = (value) =>
                typeof value === 'string' && value.length <= 80 && text.includes(value) ? value : '';
            facts.push({
                span,
                text,
                source: index.sources[ref].meta,
                actor: name(item.actor),
                target: name(item.target),
                route,
            });
        }
    }
    return facts;
}

export function mergeFacts(groups) {
    const facts = [],
        seen = new Set(),
        entities = new Map();
    for (const f of groups.flat()) {
        const key = [f.span.ref, f.span.start, f.span.end].join(':');
        if (seen.has(key)) continue;
        seen.add(key);
        const id = facts.length;
        for (const person of new Set([f.actor, f.target])) {
            if (!person) continue;
            const identity = JSON.stringify([f.route, person]);
            if (!entities.has(identity)) entities.set(identity, { person, route: f.route, refs: [] });
            entities.get(identity).refs.push(id);
        }
        facts.push({ ...f, id });
    }
    const evidence = facts.map(({ span, ...safe }) => safe);
    const context = contextFor(facts);
    const people = [...entities.values()].filter(
        (p) => p.refs.length > 1 && !p.refs.some((id) => context.distinct.includes(id)),
    );
    return { facts, evidence, people, context };
}

export function decisions(items, graph, rules) {
    return items.flatMap((item) => {
        const rule = rules.find((r) => r.id === item?.rule);
        if (
            !rule ||
            !['confirmed', 'forced', 'optional', 'pending'].includes(item.state) ||
            !Array.isArray(item.refs) ||
            !item.refs.length ||
            item.refs.length > 32 ||
            item.refs.some((i) => !Number.isInteger(i) || !graph.facts[i])
        )
            throw Error('裁决引用无效');
        const facts = item.refs.map((n) => graph.facts[n]);
        const routes = new Set(facts.map((f) => f.route).filter((r) => r !== 'shared'));
        if (routes.size > 1) throw Error('证据混用互斥开场');
        const primary = facts[0];
        const mode = reachability(primary.source);
        if (mode === 'inactive' && primary.source.disabled) return [];
        let state = item.state;
        if (mode === 'uncertain') state = 'pending';
        if ((mode === 'manual' || mode === 'conditional') && ['forced', 'confirmed'].includes(state))
            state = 'optional';
        if (mode === 'scheduled' && state === 'confirmed' && primary.source.disabled) state = 'pending';
        const support = facts.map((f) => f.span);
        const summary = state === item.state && typeof item.summary === 'string' ? item.summary.trim() : '';
        return {
            ...primary.span,
            rule,
            state,
            scope: item.scope,
            ...(rule.ranges ? { impact: readImpact(item.impact) } : {}),
            reason: typeof item.reason === 'string' ? item.reason.slice(0, 240) : '请核对原始证据',
            support,
            ...(summary ? { summary } : {}),
        };
    });
}

export function reviewReasons(index, graph, hits) {
    const reasons = [];
    if (graph.context.distinct.length) reasons.push('身份区分');
    if (index.tasks.some((t) => t.enabled)) reasons.push('后台任务');
    if (
        index.parts.some((p) =>
            /撤销|例外|许可|授权|允许|知情|未同意|没有同意|同意.{0,12}(?:恋爱|交往)|拒绝.{0,12}请求/.test(
                p.text,
            ),
        )
    )
        reasons.push('授权边界');
    if (hits.some((h) => h.state === 'pending')) reasons.push('待核');
    if (
        !hits.length &&
        new Set(graph.facts.filter((f) => f.source.kind !== 'card').map((f) => f.source.source)).size > 1
    )
        reasons.push('跨来源阴性');
    return reasons;
}
// An independent pass may disagree, but a protected event cannot vanish by omission.
export function reconcileReview(initial, final) {
    const missing = initial.filter(
        (h) =>
            ['breach', 'third'].includes(h.rule.id) &&
            !final.some(
                (v) =>
                    v.rule.id === h.rule.id &&
                    v.fragment === h.fragment &&
                    h.start < v.end &&
                    v.start < h.end,
            ),
    );
    return [
        ...final,
        ...missing.map((h) => ({
            ...h,
            state: 'pending',
            summary: '',
            reason: '初判与复核不一致，需核对这段证据。',
        })),
    ];
}
