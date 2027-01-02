// Strictness affects recommendations only. Preserve findings for review and repair.
export const levels = { relaxed: '宽松', standard: '标准', strict: '严格' };
export const explanations = {
    relaxed: '待核线索和可选分支仍列出，不提高评级。',
    standard: '待核线索和可选分支提示谨慎核查。',
    strict: '可选分支命中绝对雷也不推荐，待核线索仍提示谨慎核查。',
};
export function isBlocking(severity) {
    return severity === 'serious' || severity === 'block';
}
export function riskLevel(hit, strictness = 'standard') {
    const block = isBlocking(hit.rule.severity);
    if (hit.state === 'pending') return strictness === 'relaxed' ? 0 : 1;
    if (hit.state === 'optional') {
        if (strictness === 'relaxed') return 0;
        return strictness === 'strict' && block ? 2 : 1;
    }
    return block ? 2 : 1;
}
export function rating(result, strictness = 'standard') {
    const { decision: d, complete, errors, findings } = result;
    const partial = !!d?.sampled && !d.all;
    const incomplete = !!(errors.length || d?.failed || (!complete && !partial && !d?.early));
    const risk = findings.reduce((max, h) => Math.max(max, riskLevel(h, strictness)), 0);
    return { level: incomplete ? 'incomplete' : ['clear', 'review', 'avoid'][risk], partial, risk };
}
