import { rating, riskLevel } from '../domain/rating.js';
export const states = { confirmed: '明确设定', forced: '强制剧情', optional: '可选分支', pending: '待确认' };

function priority(hit) {
    if (hit.state === 'pending') return 3;
    if (hit.state === 'optional') return 2;
    return ['block', 'serious'].includes(hit.rule.severity) ? 0 : 1;
}

// One passage can explain several tags, each with its own certainty and supporting references.
export function groupEvidence(findings, strictness, copies) {
    const originals = new Map();
    for (const [primary, aliases] of copies ?? []) for (const alias of aliases) originals.set(alias, primary);
    const groups = new Map();
    for (const hit of [...findings].sort(
        (a, b) => riskLevel(b, strictness) - riskLevel(a, strictness) || priority(a) - priority(b),
    )) {
        const fragment = originals.get(hit.fragment) ?? hit.fragment;
        const { kind, id, path } = fragment;
        const key = JSON.stringify([kind, id, path, hit.start, hit.end]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(fragment === hit.fragment ? hit : { ...hit, fragment });
    }
    return [...groups.values()];
}

export function headline(result, onlyLikes, strictness = 'standard') {
    const { level, partial, risk } = rating(result, strictness);
    if (onlyLikes) return [level === 'incomplete' ? '喜好检查未完成' : '喜好检查结果', 'neutral'];
    if (level === 'incomplete') return [risk === 2 ? '已发现雷点，检查未完成' : '检查未完成', 'neutral'];
    if (level === 'avoid') return ['不推荐', 'danger'];
    if (level === 'review') return ['谨慎核查', 'caution'];
    return [partial ? '抽查未发现雷点' : result.findings.length ? '当前标准下无雷点' : '无雷点', 'clear'];
}

export function scopeNote({ decision: d, complete, limits }, t = (value) => value) {
    if (d?.failed) return t('快速检查未能完成，未自动转为全量检查。');
    if (d?.mode === 'oneshot')
        return t('已一次提交全部 ') + d.sent + t(' 段。') + (d.all ? '' : t('模型未确认完整覆盖。'));
    if (d?.fallback) return t('初筛证据不足，已转入全面审查。');
    if (d?.early) return t('已提交 ') + d.sent + '/' + d.total + t(' 段，命中后提前结束。');
    if (d?.sampled && !d.all) return t('仅抽查 ') + d.sent + '/' + d.total + t(' 段，未查部分仍可能有遗漏。');
    if (!complete) return t('部分内容未能核对，不能排除其他风险。');
    if (limits?.length) return t('部分内容只能静态检查，详见下方检查范围。');
    if (d?.mode === 'avoid') return t('快速避雷 · 已核对所选材料，仅列代表性结果。');
    return t('已核对所选材料。');
}

// A model may reuse one explanation across tags referring to the same passage.
export function explanationsFor(group, label = (rule) => rule.label) {
    const labelsByText = new Map();
    for (const { rule, summary } of group) {
        if (typeof summary !== 'string' || !summary.trim()) continue;
        const text = summary.trim();
        if (!labelsByText.has(text)) labelsByText.set(text, new Set());
        labelsByText.get(text).add(label(rule));
    }
    return Array.from(labelsByText, ([text, labels]) => ({ text, labels: [...labels] }));
}

// Render a rule once per state without losing its other explanations or references.
export function tagRows(group, label = (rule) => rule.label) {
    const rows = new Map();
    for (const { state, rule } of group) {
        if (!rows.has(state)) rows.set(state, new Set());
        rows.get(state).add(label(rule));
    }
    return [...rows].map(([state, labels]) => ({ state, labels: [...labels] }));
}
