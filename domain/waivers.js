// Conditions are data for semantic review, never executable filters on local matches.
export function readWaivers(rows, known) {
    if (!Array.isArray(rows) || rows.length > 50) throw Error('每个方案最多 50 条豁免。');
    const seen = new Set();
    return rows.map((row) => {
        if (
            !known.has(row?.rule) ||
            typeof row.enabled !== 'boolean' ||
            typeof row.text !== 'string' ||
            !row.text.trim() ||
            row.text.length > 300
        )
            throw Error('请选择雷点，填写 1 至 300 字的豁免条件。');
        const text = row.text.trim();
        const key = JSON.stringify([row.rule, text]);
        if (seen.has(key)) throw Error('这个雷点已经有相同的豁免条件。');
        seen.add(key);
        return { rule: row.rule, text, enabled: row.enabled };
    });
}
export function conditionsFor(profile, id) {
    return (profile.waivers ?? []).filter((w) => w.enabled && w.rule === id).map((w) => w.text);
}
export function attachConditions(rule, conditions) {
    const unique = [...new Set(conditions)].sort();
    return unique.length ? { ...rule, exceptions: unique } : rule;
}
