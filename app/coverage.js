import { reportInstruction } from '../domain/explanation.js';
import { InspectionInputError, requireCompleteInput } from './inspection-input.js';
import {
    auditEvidence,
    missingRules,
    repairRules,
    auditMessages,
    auditVerdict,
    taskGuidance,
} from '../domain/audit.js';
import {
    fillContext,
    reviewBatchSize,
    focusedMessages,
    reviewQueue,
    reviewContext,
    combineReview,
} from '../domain/focus.js';
import { inventory, coverageMessages, validateRow, passages } from '../domain/coverage.js';
import { assess } from '../domain/assessment.js';
import { applyPolicy } from '../domain/policy.js';
import { budget, request } from './runner.js';

const FULL_OUTPUT = 32768;
const FILL_OUTPUT = 16384;
const TOTAL_OUTPUT = 262144;

export function coveragePlan(report, focused = false) {
    if (focused) requireCompleteInput(report);
    const units = inventory(report);
    const length = JSON.stringify(units.map((u) => u.data)).length;
    if (!units.length) throw new InspectionInputError('没有可检查的正文，未发起请求。');
    if (units.length > 600 || length > 480000)
        throw new InspectionInputError(
            '逐项审查需要核对 ' +
                units.length +
                ' 项、' +
                length +
                ' 字符，超出 600 项或 480000 字符的限制。请减少选材或切换模式。',
        );
    const extra = focused ? Math.min(6, Math.ceil(units.length / reviewBatchSize)) : 0;
    const requests = Math.min(40, 5 + Math.ceil(units.length / 4) + extra + Number(focused));
    const first = Math.min(FULL_OUTPUT, Math.max(8192, units.length * 336, Math.ceil(length / 10)));
    return {
        mode: focused ? 'focused' : 'coverage',
        extra,
        reviewLimit: extra * reviewBatchSize,
        units,
        requests,
        first,
        fill: FILL_OUTPUT,
        chars: length + 16000 + (requests - 1) * 84000,
        output: Math.min(TOTAL_OUTPUT, first + (requests - 1) * FILL_OUTPUT),
    };
}

// Invalid or duplicated rows stay in the work queue. Never trust model-supplied totals.
function accept(reply, targets, rules, done, repair, focused = false) {
    const c = reply?.choices?.[0];
    if (c?.finish_reason !== 'stop' || c.message?.refusal) return;
    let response;
    try {
        response = JSON.parse(c.message.content);
    } catch {
        return;
    }
    const rows = response?.rows;
    if (!Array.isArray(rows)) return response;
    const unique = new Map();
    for (const row of rows) {
        if (Array.isArray(row)) unique.set(row[0], unique.has(row[0]) ? null : row);
    }
    for (const unit of targets) {
        try {
            const row = unique.get(unit.id);
            const checked = validateRow(unit, row, rules, repair, focused);
            done.set(unit.id, checked);
        } catch {
            /* Only this unit needs a new citation. */
        }
    }
    return response;
}

function context(units, targets) {
    const ids = new Set(targets.map((u) => u.id));
    for (const u of units)
        if (u.kind === 'task' && (ids.has(u.id) || u.data.prompts.some((id) => ids.has(id)))) {
            ids.add(u.id);
            for (const id of u.links) ids.add(id);
        }
    return units.filter((u) => ids.has(u.id) || u.data.fields?.some(([field]) => field === 'description'));
}

export async function coverageAnalysis({
    report,
    plan,
    route,
    rules,
    signal,
    progress = () => {},
    policy,
    timeout = 240000,
    brief,
}) {
    const { units } = plan,
        meter = budget(plan),
        done = new Map(),
        gaps = [...report.gaps];
    const missing = () => units.filter((u) => !done.has(u.id));
    let initial = 0;
    const review = { selected: [], verified: [], changes: [], disagreements: [] };
    const focused = plan.mode === 'focused';
    let verdict;
    const globalHits = [];
    const truncated = new Set();
    const fillMaterial = focused ? fillContext : context;
    const fits = (material) =>
        JSON.stringify(focused ? passages(material).materials : material.map((u) => u.data)).length <= 72000;
    async function ask(messages, stage, targets = []) {
        messages = messages.map((m) =>
            m.role === 'system' ? { ...m, content: reportInstruction(m.content, route.reportLanguage) } : m,
        );
        const first = stage === 'overview';
        const length = messages.reduce((n, m) => n + m.content.length, 0);
        const max = first ? plan.first : Math.min(plan.fill, plan.output - meter.usage.output);
        if (max < 1024) throw Error('输出预算不足，检查未完成');

        meter.charge(length, max);
        progress(stage, meter.usage.calls, plan.requests);
        const body = { model: route.model, temperature: 0, stream: false, messages, max_tokens: max };
        if (route.thinking) {
            // Large overviews reserve space for the checklist. A failed repair must not affect siblings.
            const think =
                first || !targets.length ? length <= 90000 : !targets.every((t) => truncated.has(t.id));
            body.thinking = { type: think ? 'enabled' : 'disabled' };
        }
        const reply = await request(route.client, body, signal, timeout, stage);
        meter.record(reply.usage, max);
        return reply;
    }
    async function send(material, targets, first, second = null) {
        const repair = first && !focused ? null : (second ?? passages(material));
        const messages =
            focused && first
                ? auditMessages(repair, targets, rules)
                : focused
                  ? focusedMessages(material, targets, rules, repair, !!second, taskGuidance)
                  : coverageMessages(material, targets, rules, repair);
        if (first && focused && brief) messages[0].content += brief.instruction;
        const reply = await ask(messages, first ? 'overview' : second ? 'review' : 'fill', targets);
        if (!first) {
            for (const t of targets) {
                if (reply.choices?.[0]?.finish_reason === 'length') truncated.add(t.id);
                else truncated.delete(t.id);
            }
        }
        if (!second) {
            const response = accept(reply, targets, rules, done, repair, focused);
            if (focused && first) {
                brief?.collect(response?.notes, repair.spans);
                try {
                    verdict = auditVerdict(response, repair, rules);
                    globalHits.push(...verdict.findings);
                } catch {
                    gaps.push('全局判定或引用无效，已保留逐项证据');
                }
            }
            return;
        }
        const verified = new Map();
        accept(reply, targets, rules, verified, repair, true);
        for (const [id, next] of verified) {
            const prev = done.get(id);
            const merged = combineReview(prev, next);
            review.verified.push(id);
            if (prev.type !== next.type)
                review.disagreements.push({ id, initial: prev.type, second: next.type });
            if (
                prev.type !== merged.type ||
                prev.hits.length !== merged.hits.length ||
                prev.hits.some((h, i) => merged.hits[i] !== h)
            )
                review.changes.push(id);
            done.set(id, merged);
        }
    }
    try {
        await send(units, units, true);
        initial = done.size;
        for (const size of [6, 2, 1]) {
            const todo = missing()
                .filter((u) => u.sources.length)
                .sort((a, b) => Number(b.kind === 'task') - Number(a.kind === 'task'));
            while (todo.length) {
                if (focused && meter.usage.calls >= plan.requests - plan.extra - 1) break;
                signal.throwIfAborted();
                let n = Math.min(size, todo.length);
                let targets = todo.slice(0, n),
                    material = fillMaterial(units, targets);
                while (n > 1 && !fits(material)) {
                    targets = todo.slice(0, --n);
                    material = fillMaterial(units, targets);
                }
                todo.splice(0, n);
                if (fits(material)) await send(material, targets, false);
            }
        }
        if (focused) {
            const candidates = reviewQueue(units, done, globalHits);
            const queue = candidates.slice(0, plan.reviewLimit);
            review.skipped = candidates.length - queue.length;
            review.selected = queue.map((u) => u.id);
            while (queue.length) {
                signal.throwIfAborted();
                const targets = queue.splice(0, reviewBatchSize);
                await send([], targets, false, reviewContext(units, targets, done));
            }
            // Repack failed citations, then isolate at most one batch of remaining
            // failures. Never spend a retry slot on a previously verified target.
            const selected = candidates.slice(0, review.selected.length);
            const failedBatch = () =>
                selected.filter((u) => !review.verified.includes(u.id)).slice(0, reviewBatchSize);
            const retry = failedBatch();
            if (retry.length && meter.usage.calls < plan.requests) {
                signal.throwIfAborted();
                await send([], retry, false, reviewContext(units, retry));
                if (selected.length > reviewBatchSize) {
                    for (const target of failedBatch()) {
                        if (meter.usage.calls >= plan.requests) break;
                        signal.throwIfAborted();
                        await send([], [target], false, reviewContext(units, [target]));
                    }
                }
            }
        }
    } catch (e) {
        signal.throwIfAborted();
        gaps.push(e.message);
    }
    signal.throwIfAborted();
    if (review.selected.length !== review.verified.length) gaps.push('部分疑点复核未通过，已保留初审证据');
    const remaining = missing().map((u) => u.id);
    if (remaining.length) gaps.push('仍有 ' + remaining.length + ' 项证据未验证');
    if (verdict) {
        const missing = missingRules(rules, verdict, auditEvidence(globalHits, done.values()));
        if (missing.length) {
            review.ruleRetry = missing.map((r) => r.id);
            try {
                signal.throwIfAborted();
                const repaired = await repairRules(passages(units), missing, (messages) =>
                    ask(messages, 'fill'),
                );
                globalHits.push(...repaired);
            } catch {
                signal.throwIfAborted();
                gaps.push('全局标签核对未完成，保留已验证证据');
            }
        }
    }
    const hits = [],
        seen = new Set();
    for (const h of auditEvidence(globalHits, done.values())) {
        const key = JSON.stringify([h.rule.id, h.ref, h.start, h.end, h.state, h.scope, h.impact]);
        if (!seen.has(key)) {
            seen.add(key);
            hits.push(h);
        }
    }

    for (const h of report.hits) if (h.fragment.format) hits.push({ ...h, state: 'pending' });
    const rows = units.map((u) => ({
        id: u.id,
        kind: u.kind,
        type: done.get(u.id)?.type,
        flags: [...u.flags],
        dismissed: done.get(u.id)?.dismissed ?? [],
        rules: done.get(u.id)?.hits.map((h) => h.rule.id) ?? [],
        prompts: u.data.prompts,
        gated: u.data.gated,
        manual: u.data.manual,
        uid:
            u.kind === 'entry' && /^\d+$/.test(u.sources[0].fragment.uid)
                ? u.sources[0].fragment.uid
                : undefined,
    }));
    const result = assess({ hits, gaps, semantic: { total: units.length, reviewed: done.size } });
    return applyPolicy(
        {
            ...result,
            coverage: { initial, remaining, rows, ...(focused ? { review } : {}) },
            reviewed: done.size,
            usage: meter.usage,
            reasons: [],
        },
        policy,
    );
}
