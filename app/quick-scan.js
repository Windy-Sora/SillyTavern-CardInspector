import { relationshipReview, relationshipAdditions } from '../domain/authorization.js';
import { inventory } from '../domain/coverage.js';
import { budgetPacket } from '../domain/budget-packet.js';
import { decisionMessages, decide } from '../domain/decision.js';
import { assess, verdictFor } from '../domain/assessment.js';
import { budget, request } from './runner.js';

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

function prepare(packet, rules, limit, instruction = '') {
    const messages = decisionMessages(packet, rules, 'avoid');
    messages[0].content += instruction;
    const length = messages.reduce((n, m) => n + m.content.length, 0);
    return length <= limit && packet.spans.size ? { packet, rules, messages, length } : null;
}

function sample(plan, report, rules) {
    const packet = budgetPacket(plan.units, report.hits, rules, initial.chars);
    return prepare(packet, rules, initial.chars);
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

function followup(packet, hit, plan) {
    const refs = new Set();
    const neighbors = [];
    for (const [i, f] of packet.spans) {
        if (!hit.support.some((s) => s.ref === f.span.ref && s.start === f.span.start)) continue;
        refs.add(i);
        for (const j of [i - 1, i + 1])
            if (packet.spans.get(j)?.span.fragment === f.span.fragment) neighbors.push(j);
    }
    const rules = plan?.rules ?? [hit.rule];
    const instruction = plan?.instruction ?? '只复核本次待核规则。依据不足仍填pending。';
    const build = () => prepare(subset(packet, refs), rules, review.chars, instruction);
    // Never trim a change of permission out of the review. Fill any remaining
    // space with terms, relationship context and adjacent passages, in that order.
    for (const id of plan?.changes ?? []) refs.add(id);
    let job = build();
    if (!job) return null;
    for (const id of [...(plan?.refs ?? []), ...neighbors]) {
        if (refs.has(id)) continue;
        refs.add(id);
        const expanded = build();
        if (expanded) job = expanded;
        else refs.delete(id);
    }
    return job;
}

export async function quickAnalysis({ report, plan, route, rules, signal, policy, timeout, progress }) {
    const meter = budget(plan);
    const job = sample(plan, report, rules);
    const fail = (message) => ({
        ...assess({ hits: [], gaps: [...report.gaps, message] }),
        usage: meter.usage,
        reasons: [],
        reviewed: 0,
        decision: { mode: 'avoid', failed: true },
    });
    if (!job) return fail('材料为空或所选规则超过快速预算，未发起请求。');
    async function send(input, limit, stage) {
        signal.throwIfAborted();
        meter.charge(input.length, limit.output);
        progress(stage, meter.usage.calls, plan.requests);
        const reply = await request(
            route.client,
            {
                model: route.model,
                messages: input.messages,
                temperature: 0,
                stream: false,
                max_tokens: limit.output,
            },
            signal,
            timeout,
            stage,
        );
        meter.record(reply?.usage, limit.output);
        return decide(reply, input.packet, input.rules, 'avoid', report, policy);
    }
    let result;
    try {
        result = await send(job, initial, 'probe');
    } catch {
        signal.throwIfAborted();
    }
    if (!result) return fail('快速检查未完成或引用无效。没有自动追加全量请求。');
    result.usage = meter.usage;
    const blocked = result.findings.some(
        (h) => h.rule.severity === 'block' && ['confirmed', 'forced'].includes(h.state),
    );
    const pending = result.findings.find((h) => h.state === 'pending' && !h.fragment.format);
    const relationship = relationshipReview(job.packet, result.findings, rules);
    if (blocked && relationship?.hit.rule.severity !== 'block') return result;
    const relationshipJob = relationship && followup(job.packet, relationship.hit, relationship);
    const next = relationshipJob || (pending && followup(job.packet, pending));
    if (!next) return result;
    const reviewingRelationship = !!relationshipJob;
    try {
        const checked = await send(next, review, 'review');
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
                !checked
                    ? '关系复核未完成，保留初判'
                    : additions.length
                      ? '关系复核补充依据'
                      : '关系复核未增加命中',
            );
        } else {
            const replacement = checked?.findings.find(
                (h) =>
                    h.rule.id === pending.rule.id &&
                    h.ref === pending.ref &&
                    h.start === pending.start &&
                    h.state !== 'pending',
            );
            if (replacement) result.findings = result.findings.map((h) => (h === pending ? replacement : h));
            result.reasons.push(replacement ? '已核实疑点' : '证据不足，保留待核');
        }
        Object.assign(result, verdictFor(result.findings, !result.errors.length, result.limits));
    } catch {
        signal.throwIfAborted();
        result.reasons.push(reviewingRelationship ? '关系复核失败，保留初判' : '复核失败，保留待核');
    }
    return result;
}
