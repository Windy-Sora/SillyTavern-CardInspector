// Use the same source classification for both the model and the local evidence check.
export function evidenceMaterial(unit) {
    const { checks, ...data } = unit.data;
    const path = unit.sources[0]?.fragment.path ?? '';
    const origin =
        unit.kind === 'task'
            ? 'ruby'
            : unit.kind === 'entry'
              ? 'lore'
              : path.includes('/alternate_greetings/')
                ? 'alternate'
                : path.endsWith('/first_mes')
                  ? 'opening'
                  : data.fields.some(([key]) => key === 'regexStory')
                    ? 'rendered'
                    : 'card';
    return { ...data, origin };
}

export const evidencePrompt =
    '只返回 {"rows":[...]}，rows 是非空二维数组，行间逗号分隔，每行是一个四元组 ["状态","材料id","原文连续短语","简短报告"]，材料id必须照抄所引材料的id字段。不要输出总判定或Markdown。每项从对应编号的fields照抄一段支持结论的连续短语（建议6至20字，不加省略号，不作改写），不在报告里重复引文或编号。报告使用指定语言。依据不同，分行列出。present=明确存在（含背景既往事件，能跳过阅读不代表能规避），optional=仅明确可选剧情或备选开场（条件分支明确即为optional，不因还没发生降为unclear），unclear=有具体但未证实的疑点，absent=全部未发现且无疑点（仅一行，引用最相关的排除证据）。严禁用排除项凑命中。opening是默认开场，alternate是独立备选开场，仅其本身发生的事件按optional，不能合并为共同历史；lore是世界书，关键词触发不代表剧情可跳过；rendered是正则展示。Ruby任务不证明执行，引用其prompts对应E正文而非T，区分记录、指令和事实。同一角色合并，优先主要关系，最多40行。长材料优先保留证据最强的12至18行，每行报告尽量不超过65字，先保证JSON闭合。disabled 为 true 且没有任务 prompts 调用的条目不列作命中。提交前剔除排除项，不满足条件就返回absent。' +
    '每个结论只选一处最有力的原文。E只能引content，F引叙事字段，不能引标题、触发词、模板、指令或报告。优先复制同一句中连续8至16字，保留否定词，避开换行和转义符。不得拼接或概括引文。编号写E1而非[E1]。返回前逐行对照编号和原文；不要把举例、比喻或道具功能直接认作已经发生的事件。';
const states = ['present', 'optional', 'unclear', 'absent'];
const labels = {
    zh: ['明确', '可选', '待核', '未发现'],
    en: ['Present', 'Optional', 'Unclear', 'Not found'],
};
const normalize = (s) =>
    s
        .normalize('NFC')
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'")
        .replace(/[，：；！？（）]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
        .replace(/\s+/gu, '');
const failed = { status: null, text: '', invalid: true };

// Use the same admissible fields for initial citations and targeted repairs.
export function evidenceTexts(material) {
    const entry = material.origin === 'lore' || material.id?.startsWith('E');
    return (material.fields ?? [])
        .filter(
            ([key, body]) =>
                typeof body === 'string' &&
                (entry ? key === 'content' : key !== 'comment' && key !== 'triggerKeys'),
        )
        .map(([, text]) => text);
}

function canonicalRow(row) {
    if (!Array.isArray(row) || row.length !== 4 || !row.every((v) => typeof v === 'string' && v.trim()))
        return null;
    const [state, ref, quote, summary] = row.map((v) => v.trim());
    const id = ref.replace(/^\[([FE]\d+)\]$/, '$1');
    if (!states.includes(state) || summary.length > 1600 || quote.length > 180 || !/^([FE])\d+$/.test(id))
        return null;
    return [state, id, quote, summary];
}

export function parseEvidence(raw) {
    if (typeof raw !== 'string') return failed;
    let rows;
    const payload = raw.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i, '$1');
    try {
        rows = JSON.parse(payload);
    } catch {
        // Only repair redundant delimiters outside complete tuples.
        // Never slice out a plausible subset of a truncated or mixed response.
        let candidate;
        if (payload.endsWith(']]]')) candidate = payload.slice(0, -1);
        else if (/\]\s*,\s*\]$/.test(payload)) candidate = payload.replace(/,\s*\]$/, ']');
        else if (/^\[\s*"/.test(payload) && payload.endsWith(']')) candidate = '[' + payload + ']';
        else return failed;
        try {
            rows = JSON.parse(candidate);
            if (!Array.isArray(rows) || !rows.every(Array.isArray)) return failed;
        } catch {
            return failed;
        }
    }
    // Older providers return arrays; reject envelopes carrying competing verdicts.
    if (rows && !Array.isArray(rows) && typeof rows === 'object' && Object.keys(rows).length === 1)
        rows = rows.rows;
    // Some providers omit the outer array for one unambiguous tuple.
    if (Array.isArray(rows) && canonicalRow(rows)) rows = [rows];
    if (!Array.isArray(rows) || !rows.length || rows.length > 40) return failed;
    return rows;
}
// Derive the verdict from cited rows. A malformed or ungrounded row never yields a clean scan.
export function verifyEvidence(raw, materials, language, onRejected, reviewed = new Set()) {
    const rows = parseEvidence(raw);
    if (!Array.isArray(rows)) return failed;
    const sources = new Map(materials.map((m) => [m.id, m]));
    const prompts = new Set(materials.flatMap((m) => m.prompts ?? []));
    const valid = [],
        seen = new Set();
    const corpus = materials
        .filter((m) => m.fields)
        .map((m) => ({
            id: m.id,
            texts: evidenceTexts(m).map(normalize),
        }));
    let corrected = 0;
    const rejected = {};
    function reject(reason) {
        rejected[reason] = (rejected[reason] ?? 0) + 1;
    }
    for (const [index, item] of rows.entries()) {
        const row = canonicalRow(item);
        if (!row) {
            reject('format');
            continue;
        }
        const [state, ref, quote, summary] = row;
        const needle = normalize(quote);
        if (state === 'absent' && rows.length !== 1) {
            reject('conflict');
            continue;
        }
        const matches = corpus.filter((m) =>
            m.texts.some((t) => t.includes(needle) && (needle.length >= 3 || needle === t)),
        );
        // An exact unique excerpt can recover a misnumbered source, never guess between copies.
        let id = ref;
        if (!matches.some((m) => m.id === ref)) {
            if (matches.length !== 1 || needle.length < 6) {
                const target = sources.get(ref);
                if (
                    state !== 'absent' &&
                    needle.length >= 3 &&
                    target?.fields &&
                    (!target.disabled || prompts.has(ref))
                )
                    onRejected?.(index, row, target);
                reject(matches.length > 1 ? 'ambiguous' : 'unmatched');
                continue;
            }
            id = matches[0].id;
            corrected++;
        }
        const source = sources.get(id);
        if (source.disabled && !prompts.has(id) && state !== 'absent') {
            reject('disabled');
            continue;
        }
        const status = source.origin === 'alternate' && state === 'present' ? 'optional' : state;
        const line =
            '- **' +
            (reviewed.has(index) ? (language === 'en' ? 'Reviewed · ' : '复核 · ') : '') +
            labels[language === 'en' ? 'en' : 'zh'][states.indexOf(status)] +
            '** · ' +
            summary.trim().replace(/\s+/g, ' ') +
            ' [' +
            id +
            ']';
        if (!seen.has(line)) valid.push({ status, line });
        seen.add(line);
    }
    const dropped = Object.values(rejected).reduce((a, b) => a + b, 0);
    const invalid = dropped > 0;
    const status = states.find((s) => valid.some((v) => v.status === s));
    // A verified route survives a bad citation, but malformed or contradictory rows
    // cannot establish that a route is the only way the event occurs.
    const uncertain = status !== 'present' && (rejected.conflict || rejected.format);
    return {
        status: uncertain ? null : (status ?? null),
        corrected,
        counts: { received: rows.length, verified: rows.length - dropped, displayed: valid.length, rejected },
        partial: invalid,
        invalid: !status || !!uncertain,
        text: valid.map((v) => v.line).join('\n'),
    };
}
