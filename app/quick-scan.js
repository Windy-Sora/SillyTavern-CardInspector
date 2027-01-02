import { concernsRelationships, timelineRefs, refutesPending } from '../domain/relationship-context.js';
import { relationshipReview, relationshipAdditions } from '../domain/authorization.js';
import { inventory } from '../domain/coverage.js';
import { budgetPacket } from '../domain/budget-packet.js';
import { RequestError } from '../domain/request-error.js';
import { readQuickReply, quickResult, mergeReceipts, markIncomplete } from '../domain/quick-receipt.js';
import { decisionMessages } from '../domain/decision.js';
import { assess, verdictFor } from '../domain/assessment.js';
import { recovery } from './recovery.js';
import { budget } from './runner.js';

// Bound serialized request characters and generated tokens independently of card size.
const initial = { chars: 20000, output: 4096 };
const review = { chars: 5000, output: 2048 };
export function quickPlan(report) {
    return {
        mode: 'avoid',
        units: inventory(report),
        requests: 2,
        sampleChars: initial.chars,
        reviewChars: review.chars,
        chars: initial.chars + review.chars,
        output: initial.output + review.output,
    };
}

function prepare(packet, rules, limit, language, instruction = '') {
    const messages = decisionMessages(packet, rules, 'avoid', null, language);
    messages[0].content += instruction;
    const length = messages.reduce((n, m) => n + m.content.length, 0);
    return length <= limit && packet.spans.size ? { packet, rules, messages, length } : null;
}

export function sample(plan, report, rules, language) {
    const packet = budgetPacket(plan.units, report.hits, rules, initial.chars, language);
    return prepare(packet, rules, initial.chars, language);
}

// Keep the original IDs so a review cannot cite a different event by renumbering it.
function subset(packet, refs) {
    const spans = new Map([...packet.spans].filter(([n]) => refs.has(n)));
    const items = [];
    for (const m of packet.items) {
        if (!m.fields) continue;
        const fields = m.fields
            .map(([key, lines]) => [key, lines.filter(([n]) => refs.has(n))])
            .filter(([, lines]) => lines.length);
        if (fields.length) items.push({ ...m, fields });
    }
    const tasks = packet.items.filter(
        (m) => m.prompts && [...m.prompts, ...(m.inputs ?? [])].some((id) => items.some((u) => u.id === id)),
    );
    return { items: items.concat(tasks), spans, partial: true, total: packet.total };
}

function followup(packet, hit, language, plan) {
    const refs = new Set();
    const neighbors = [];
    let anchor;
    for (const [i, f] of packet.spans) {
        if (!hit.support.some((s) => s.ref === f.span.ref && s.start === f.span.start)) continue;
        refs.add(i);
        if (hit.ref === f.span.ref && hit.start === f.span.start) anchor = i;
        for (const j of [i - 1, i + 1])
            if (packet.spans.get(j)?.span.fragment === f.span.fragment) neighbors.push(j);
    }
    if (!anchor) return null;
    const rules = plan?.rules ?? [hit.rule];
    const instruction =
        plan?.instruction ??
        '只复核本次待核规则。依据不足仍填pending。' +
            (concernsRelationships(rules)
                ? '若有明确反证，返回空hits和dismissal对象，含rule、reason（negated明确否定或禁令、clarified澄清、timeline时间不重叠）、refs（首引原疑点段号' +
                  anchor +
                  '，再引反证）。仅凭作者保证不能排除实际事件。'
                : '');
    const build = () => prepare(subset(packet, refs), rules, review.chars, language, instruction);
    // Never trim a change of permission out of the review. Fill any remaining
    // space with terms, relationship context and adjacent passages, in that order.
    for (const id of plan?.changes ?? []) refs.add(id);
    let job = build();
    if (!job) return null;
    const context = plan?.refs ?? (concernsRelationships(rules) ? timelineRefs(packet) : []);
    for (const id of [...context, ...neighbors]) {
        if (refs.has(id)) continue;
        refs.add(id);
        const expanded = build();
        if (expanded) job = expanded;
        else refs.delete(id);
    }
    return job;
}

// Repair competes with semantic review for the same second call. Only resend
// material from the original sample, retaining its IDs and Ruby dependencies.
function correction(job, receipt, language) {
    const { packet, rules } = job;
    const instruction =
        '独立核对这批材料，checked 逐一列出实际读过的材料编号。只引用本次 fields 中的正文段号，按要求返回完整 JSON。';
    if (receipt.retry && !receipt.invalid) {
        const retry = prepare(packet, rules, review.chars, language, instruction);
        return retry && { job: retry, replaces: true };
    }
    // Do not repeat refusals, wholly missing receipts or unrelated protocol errors.
    if (!receipt.invalid && (receipt.issues.length || !receipt.checked.size)) return null;
    const ids = new Set();
    if (receipt.invalid) {
        if (!receipt.anchors.size) return null;
        for (const item of packet.items)
            if (item.fields?.some(([, lines]) => lines.some(([ref]) => receipt.anchors.has(ref))))
                ids.add(item.id);
    } else {
        for (const item of packet.items) if (!receipt.checked.has(item.id)) ids.add(item.id);
    }
    if (!ids.size) return null;
    for (const task of packet.items) {
        if (!task.prompts) continue;
        const related = [...task.prompts, ...(task.inputs ?? [])];
        if (ids.has(task.id) || related.some((id) => ids.has(id))) {
            ids.add(task.id);
            for (const id of related) ids.add(id);
        }
    }
    const items = packet.items.filter((item) => ids.has(item.id));
    const spans = new Map();
    for (const m of items)
        for (const [, lines] of m.fields ?? []) for (const [id] of lines) spans.set(id, packet.spans.get(id));
    const retry = prepare(
        { items, spans, partial: true, total: packet.total },
        rules,
        review.chars,
        language,
        instruction,
    );
    return retry && { job: retry, replaces: false };
}

function requestFailure(error) {
    return error instanceof RequestError ? error.message : '快速检查未完成，请检查接口连接或重试。';
}

export async function quickAnalysis({ report, plan, route, rules, signal, policy, timeout, progress }) {
    const meter = budget(plan);
    const job = sample(plan, report, rules, route.reportLanguage);
    const fail = (message) => ({
        ...assess({ hits: [], gaps: [...report.gaps, message] }),
        usage: meter.usage,
        reasons: [],
        reviewed: 0,
        decision: { mode: 'avoid', failed: true },
    });
    if (!job) return fail('材料为空或所选规则超过快速预算，未发起请求。');
    const session = recovery({ route, signal, timeout, progress, meter, plan, retries: 1 });
    async function send(input, limit, stage) {
        const reply = await session.send(
            stage,
            {
                model: route.model,
                messages: input.messages,
                temperature: 0,
                stream: false,
                max_tokens: limit.output,
            },
            { retryOutput: input.length <= review.chars ? review.output : 0 },
        );
        return readQuickReply(reply, input.packet, input.rules);
    }
    let first;
    try {
        first = await send(job, initial, 'probe');
    } catch (error) {
        signal.throwIfAborted();
        return fail(requestFailure(error));
    }
    let result = quickResult(first, job, report, policy);
    result.usage = meter.usage;
    if (meter.usage.calls >= plan.requests) return result;
    if (result.decision.failed) {
        const fix = !report.inputErrors?.length && correction(job, first, route.reportLanguage);
        if (!fix) return result;
        try {
            const second = await send(fix.job, review, 'repair');
            const combined = mergeReceipts(first, second, fix.replaces);
            result = quickResult(combined, job, report, policy);
            result.usage = meter.usage;
            result.reasons.push(result.decision.failed ? '已尝试补查，仍有未核实的内容' : '已补查并核对回执');
        } catch (error) {
            signal.throwIfAborted();
            markIncomplete(result, '补查失败 · ' + requestFailure(error));
        }
        return result;
    }
    const blocked = result.findings.some(
        (h) => h.rule.severity === 'block' && ['confirmed', 'forced'].includes(h.state),
    );
    const pending = result.findings.find((h) => h.state === 'pending' && !h.fragment.format);
    const relationship = relationshipReview(job.packet, result.findings, rules);
    if (blocked && relationship?.hit.rule.severity !== 'block') return result;
    const relationshipJob =
        relationship && followup(job.packet, relationship.hit, route.reportLanguage, relationship);
    const next = relationshipJob || (pending && followup(job.packet, pending, route.reportLanguage));
    if (!next) return result;
    const reviewingRelationship = !!relationshipJob;
    try {
        const response = await send(next, review, 'review');
        const checked = quickResult(response, next, report, policy);
        if (checked.decision.failed)
            markIncomplete(result, ...checked.errors.map((m) => '复核未完成 · ' + m));
        if (reviewingRelationship) {
            const additions = relationshipAdditions(relationship, next.packet, checked);
            for (const hit of additions) {
                const previous = result.findings.findIndex(
                    (h) => h.rule.id === hit.rule.id && h.ref === hit.ref && h.start === hit.start,
                );
                if (previous < 0) result.findings.push(hit);
                else if (result.findings[previous].state === 'pending') result.findings[previous] = hit;
            }
            result.reasons.push(
                checked.decision.failed
                    ? '关系复核未完成，保留初判'
                    : additions.length
                      ? '关系复核补充依据'
                      : '关系复核未增加命中',
            );
        } else {
            const replacement = checked.findings.find(
                (h) =>
                    h.rule.id === pending.rule.id &&
                    h.ref === pending.ref &&
                    h.start === pending.start &&
                    h.state !== 'pending',
            );
            if (replacement) result.findings = result.findings.map((h) => (h === pending ? replacement : h));
            if (
                !checked.decision.failed &&
                concernsRelationships(next.rules) &&
                refutesPending(response, next.packet, pending)
            ) {
                result.findings = result.findings.filter((h) => h !== pending);
                result.excluded++;
                result.reasons.push('复核找到反证，已排除此疑点');
            } else result.reasons.push(replacement ? '已核实疑点' : '证据不足，保留待核');
        }
        Object.assign(result, verdictFor(result.findings, !result.errors.length, result.limits));
        if (result.decision.sampled && !result.errors.length && !result.findings.length)
            result.verdict = '抽查暂未发现雷点';
    } catch (error) {
        signal.throwIfAborted();
        markIncomplete(result, '复核失败 · ' + requestFailure(error));
        result.reasons.push(reviewingRelationship ? '关系复核失败，保留初判' : '复核失败，保留待核');
    }
    return result;
}
