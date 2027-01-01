// One receipt per material range, plus an explicit disposition for every selected rule.
export const fullGoal =
    '全量一次检查。完整阅读后，按人物、关系、约定和事件先后核对分散在不同书目里的线索。逐一检查每个标签，先查绝对雷。发现隐瞒、多线等一般线索后，仍须独立判断背叛、第三者等所选风险，不能以轻代重。只报有依据的命中。' +
    '对每个T沿prompts回查对应E正文，区分仅记录与主动推进，结合manual和gated。checks是待验证的线索，不是结论。每个命中标签给出最可靠的代表证据，不输出分析过程。';
const rangeReceipt =
    'checked仅列实际读过的材料编号，同前缀连续编号可压缩为闭区间如["F0-F2","E3-E9","T1-T3"]，不得跨缺号。另加顶层数组clear，列出无命中的规则id。每个所选规则必须出现在hits或clear之一，待核也放hits。';

// Keep a short checklist explicit. Large inventories use ranges instead of duplicating IDs.
export function fullReceipt(items, rules) {
    const checklist = JSON.stringify({ materials: items.map((m) => m.id), rules: rules.map((r) => r.id) });
    if (checklist.length > 256) return rangeReceipt;
    return (
        '核对清单' +
        checklist +
        '。checked逐项列出实际读过的材料id。每个规则都须判定，包括普通提醒和喜好。clear必须等于清单中所有规则id减去hits中出现的规则id，不能只填绝对雷。待核放hits。'
    );
}

function covered(items, checked) {
    if (!Array.isArray(checked) || checked.length > items.length) return false;
    const missing = new Set(items.map((item) => item.id));
    for (const token of checked) {
        const range =
            typeof token === 'string' && /^([FET])(0|[1-9]\d{0,5})(?:-\1(0|[1-9]\d{0,5}))?$/.exec(token);
        if (!range) return false;
        const first = Number(range[2]),
            last = Number(range[3] ?? range[2]);
        if (last < first || last - first + 1 > missing.size) return false;
        for (let i = first; i <= last; i++) if (!missing.delete(range[1] + i)) return false;
    }
    return missing.size === 0;
}

export function fullCoverage(items, rules, { checked, clear, hits }) {
    return covered(items, checked) && ruleCoverage(rules, clear, hits);
}

export function ruleCoverage(rules, clear, hits) {
    if (!Array.isArray(clear)) return false;
    const remaining = new Set(rules.map((r) => r.id));
    for (const id of new Set(hits.map((h) => h.rule))) if (!remaining.delete(id)) return false;
    for (const id of clear) if (!remaining.delete(id)) return false;
    return remaining.size === 0;
}
