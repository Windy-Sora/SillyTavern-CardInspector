import { impactExample } from './dimensions.js';
// One receipt per material range, plus an explicit disposition for every selected rule.
export const fullGoal =
    '全量一次检查。完整阅读后，按人物、关系、约定和事件先后核对分散在不同书目里的线索。逐一检查每个标签，先查绝对雷。发现隐瞒、多线等一般线索后，仍须独立判断背叛、第三者等所选风险，不能以轻代重。只报有依据的命中。' +
    '对每个T沿prompts回查对应E正文，区分仅记录与主动推进，结合manual和gated。checks是待验证的线索，不是结论。每个命中标签给出最可靠的代表证据，不输出分析过程。';
// A verdict is required even when no rule matches. Do not ask the model to compute
// the complement of its hits, or use T-prefixed rule IDs as task identifiers.
export function fullReceipt(items, rules) {
    const ids = items.map((m) => m.id);
    const materials = JSON.stringify(ids);
    const ruleIds = JSON.stringify(rules.map((r) => r.id));
    return (
        '仅输出JSON，结构为{"checked":["F0","E1"],"verdicts":[…]}。checked必须是字符串数组，仅填实际读过的全部材料ID，禁止对象或附加文字。' +
        (materials.length <= 256
            ? '材料清单' + materials + '。'
            : '同前缀连续材料可写成闭区间如F0-F2，不得跨缺号。') +
        'verdicts严格按rules顺序逐项填满，共' +
        rules.length +
        '项。' +
        (ruleIds.length <= 256 ? '标签清单' + ruleIds + '。' : '') +
        '每个标签独立判断一次，包括含义相近的标签。无依据只写{"rule":"规则id","state":"clear"}，有依据写{"rule":"规则id","state":"confirmed","refs":[1],"scope":"other","summary":"判定摘要"' +
        impactExample(rules) +
        '}。禁止遗漏或重复标签。'
    );
}

// Accept the original split format from older routes. Never combine the two.
export function readFullResponse(raw) {
    if (!Object.hasOwn(raw, 'verdicts')) return raw;
    if (!Array.isArray(raw.verdicts) || Object.hasOwn(raw, 'hits') || Object.hasOwn(raw, 'clear'))
        throw Error('全量回执格式冲突');
    const hits = [],
        clear = [],
        seen = new Set();
    for (const row of raw.verdicts) {
        if (typeof row?.rule !== 'string' || seen.has(row.rule)) throw Error('全量标签编号无效或重复');
        seen.add(row.rule);
        if (row.state === 'clear') {
            if (Object.keys(row).length !== 2) throw Error('未命中回执含多余字段');
            clear.push(row.rule);
        } else hits.push(row);
    }
    return { checked: raw.checked, hits, clear };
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
    return !receiptIssue(items, rules, { checked, clear, hits });
}

export function receiptIssue(items, rules, { checked, clear, hits }) {
    if (!covered(items, checked)) return '材料核对回执不完整或编号无效';
    if (!ruleCoverage(rules, clear, hits)) {
        const seen = new Set([...hits.map((h) => h.rule), ...(Array.isArray(clear) ? clear : [])]);
        const missing = rules.filter((r) => !seen.has(r.id));
        return missing.length
            ? '缺少标签回执（' +
                  missing
                      .slice(0, 4)
                      .map((r) => r.label ?? r.id)
                      .join('、') +
                  (missing.length > 4 ? '等' : '') +
                  '）'
            : '标签回执无效或冲突';
    }
    return '';
}

export function ruleCoverage(rules, clear, hits) {
    if (!Array.isArray(clear)) return false;
    const remaining = new Set(rules.map((r) => r.id));
    for (const id of new Set(hits.map((h) => h.rule))) if (!remaining.delete(id)) return false;
    for (const id of clear) if (!remaining.delete(id)) return false;
    return remaining.size === 0;
}
