import { decisionFindings, evaluateDecision } from './decision.js';

// Validate each claim against its own request before combining results.
// A repaired response must never gain access to passage IDs omitted from its request.
export function readQuickReply(reply, packet, rules) {
    const choice = reply?.choices?.[0];
    const checked = new Set();
    const issues = [];
    const found = [];
    const receipt = { checked, found, issues, invalid: 0, anchors: new Set() };
    const problem = (message, retry = false) => {
        issues.push(message);
        return { ...receipt, retry };
    };
    if (choice?.message?.refusal || ['content_filter', 'refusal', 'SAFETY'].includes(choice?.finish_reason))
        return problem('模型拒绝了这次检查，或回复被内容过滤。');
    if (['length', 'max_tokens', 'MAX_TOKENS'].includes(choice?.finish_reason))
        issues.push('模型输出达到长度限制，回复被截断。');
    else if (choice?.finish_reason !== 'stop') return problem('接口没有返回正常结束的模型回复。');
    const text = choice.message?.content;
    if (typeof text !== 'string' || !text.trim()) return problem('模型没有返回正文。', true);
    let data;
    try {
        const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text.trim());
        data = JSON.parse(fenced ? fenced[1] : text);
    } catch {
        return problem('模型回复不是完整的 JSON。', true);
    }
    if (!Array.isArray(data?.hits)) return problem('模型回复缺少命中列表。', true);
    if (data.hits.length > Math.max(3, rules.length)) issues.push('模型返回的命中条数超出约定。');
    for (const hit of data.hits.slice(0, Math.max(32, rules.length))) {
        try {
            found.push(...decisionFindings(packet, rules, 'avoid', [hit]));
        } catch {
            receipt.invalid++;
            if (Array.isArray(hit?.refs)) {
                for (const ref of hit.refs.slice(0, 32)) if (packet.spans.has(ref)) receipt.anchors.add(ref);
            }
        }
    }
    if (receipt.invalid) issues.push(receipt.invalid + ' 条命中的标签、正文引用或证据组合无效。');
    // A truncated response cannot certify coverage, even if JSON happens to parse.
    if (choice.finish_reason !== 'stop') return { ...receipt, retry: true };
    if (!data.hits.length && data.dismissal) receipt.dismissal = data.dismissal;
    const expected = new Set(packet.items.map((m) => m.id));
    for (const id of Array.isArray(data.checked) ? data.checked : []) {
        if (expected.has(id)) checked.add(id);
    }
    if (!Array.isArray(data.checked) || data.checked.length !== checked.size)
        issues.push('已读编号缺失、重复或不属于本次抽查。');
    return receipt;
}

export function quickResult(receipt, job, report, policy) {
    const { packet, rules } = job;
    const result = evaluateDecision(
        { checked: [...receipt.checked] },
        receipt.found,
        packet,
        rules,
        'avoid',
        report,
        policy,
        true,
    );
    const expected = packet.items.length;
    const received = receipt.checked.size;
    result.decision.receipt = { received, expected };
    result.reviewed = received;
    const issues = [...receipt.issues];
    if (received !== expected && !result.decision.early)
        issues.push('已读回执只覆盖 ' + received + '/' + expected + ' 项。');
    if (issues.length) markIncomplete(result, ...issues);
    return result;
}

export function markIncomplete(result, ...messages) {
    result.complete = false;
    result.decision.failed = true;
    result.decision.all = false;
    result.verdict = '检查未完成';
    result.errors = [...new Set([...result.errors, ...messages])];
}

// Never remove verified evidence just because a second pass omitted it.
export function mergeReceipts(first, second, replaces) {
    const found = [...first.found];
    for (const hit of second.found) {
        if (
            !found.some(
                (h) =>
                    h.rule.id === hit.rule.id &&
                    h.ref === hit.ref &&
                    h.start === hit.start &&
                    h.state === hit.state,
            )
        )
            found.push(hit);
    }
    return {
        found,
        checked: replaces ? second.checked : new Set([...first.checked, ...second.checked]),
        issues: [...(replaces ? [] : first.issues), ...second.issues],
    };
}
