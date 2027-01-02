import { historyReceipt } from './history.js';
import { decisionMessages, decisionFindings } from './decision.js';
import { fullCoverage, readFullResponse } from './oneshot.js';
import { branchGuidance } from './focus.js';

export const taskGuidance =
    '先区分叙事事实和任务指令。角色已经明确实施的行为是confirmed，不因世界书有触发条件而变成可选。仅T引用的prompts正文能证明后台要求，inputs与history仅供理解。只记已有事件判record，要求主动生成才判generate，需条件或手动触发判conditional，对应风险为optional，不能误作已发生或待核。条件明确不等于证据不足。';

const instructions =
    '先完成全局hits，每条规则必须在hits或clear中出现，clear列出所有未命中的规则id（含提醒和喜好）。再为每个targets生成一行rows作为已读凭证，格式[编号,类型,定位段号,补充项数组]。' +
    'F/E类型为read，定位取该项自己的段号；T类型限record、conditional、generate、uncertain，定位取其prompts所指E的正文段号。' +
    '补充同类其他位置的风险，以及逐项回应checks，格式[规则id,状态,本项段号,scope,判定摘要]，排除线索状态用excluded。无补充和checks则填[]。所有段号只能用已提供的整数。' +
    taskGuidance;

// Use the same full-card verdict and cross-source citation validator as one-shot.
// Per-unit numbered receipts replace the flat list of read IDs.
export function auditMessages(segments, targets, rules) {
    const checklist =
        '规则清单' +
        JSON.stringify(rules.map((r) => r.id)) +
        '。clear只列清单中未出现在全局hits里的全部规则id，不可漏掉喜欢项或重复填写。refs首段必须是正文，不能引用名称、关键词或任务编号。';
    return decisionMessages({ items: segments.materials, partial: false }, rules, 'oneshot', {
        instructions: instructions + branchGuidance + historyReceipt(rules) + checklist,
        targets: targets.map((t) => t.id),
    });
}

export function auditVerdict(response, segments, rules) {
    const { hits, clear } = response;
    if (!Array.isArray(hits) || hits.length > Math.max(128, rules.length)) throw Error('全局结果无效');
    const invalid = new Set(),
        findings = [];
    try {
        findings.push(...decisionFindings(segments, rules, 'oneshot', hits));
    } catch {
        // Only the bad rule needs a second read. Keep valid sibling citations.
        for (const hit of hits) {
            try {
                findings.push(...decisionFindings(segments, rules, 'oneshot', [hit]));
            } catch {
                invalid.add(hit?.rule);
            }
        }
    }
    return { findings, clear, hits, invalid };
}

export function missingRules(rules, { clear, hits, invalid = new Set() }, evidence) {
    const known = new Set(rules.map((r) => r.id));
    if (!Array.isArray(clear) || clear.some((id) => !known.has(id)) || hits.some((h) => !known.has(h?.rule)))
        return rules;
    const reported = new Set(hits.map((h) => h.rule));
    const negatives = new Set(),
        conflicts = new Set(invalid);
    for (const id of clear) {
        if (negatives.has(id) || reported.has(id)) conflicts.add(id);
        negatives.add(id);
    }
    const supported = new Set(
        evidence
            .filter((h) => ['confirmed', 'forced', 'optional'].includes(h.state) && h.support?.length)
            .map((h) => h.rule.id),
    );
    return rules.filter(
        ({ id }) => conflicts.has(id) || (!reported.has(id) && !negatives.has(id) && !supported.has(id)),
    );
}

// Never infer absence from a partial sample or from an invalid repair.
export async function repairRules(segments, rules, ask) {
    const packet = { items: segments.materials, spans: segments.spans, partial: false };
    const messages = decisionMessages(packet, rules, 'oneshot');
    messages[0].content += branchGuidance;
    const reply = await ask(messages);
    const c = reply?.choices?.[0];
    if (c?.finish_reason !== 'stop' || c.message?.refusal) throw Error('标签补查未完成');
    const response = readFullResponse(JSON.parse(c.message.content));
    const evidence = decisionFindings(packet, rules, 'oneshot', response.hits);
    if (!fullCoverage(packet.items, rules, response)) throw Error('标签补查回执无效');
    return evidence;
}

// Preserve the global verdict for the same cited event. A second reading can
// resolve a pending claim or add another event, never erase cross-book context.
export function auditEvidence(globalHits, rows) {
    const key = (h) => JSON.stringify([h.rule.id, h.ref, h.start, h.end, h.impact]);
    const global = new Map(globalHits.map((h) => [key(h), h]));
    const local = [];
    for (const row of rows)
        for (const h of row.hits) {
            const prior = global.get(key(h));
            if (!prior) local.push(h);
            else if (prior.state === 'pending' && h.state !== 'pending') global.set(key(h), h);
        }
    return [...global.values(), ...local];
}
