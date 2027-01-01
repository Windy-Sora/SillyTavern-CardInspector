// Deliberately keep a card-level preset to avoid RUBY's local fallback.
export function standby() {
    return {
        activePresetId: 'ci-standby',
        summaryProvider: '',
        cardScripts: {},
        jailbreak: null,
        presets: [
            {
                id: 'ci-standby',
                name: '本卡停用',
                tasks: [],
                referencePool: [],
                startupTask: { enabled: false },
                director: { enabled: false },
            },
        ],
    };
}
const fields = new Set([
    'description',
    'personality',
    'scenario',
    'first_mes',
    'mes_example',
    'creator_notes',
    'system_prompt',
    'post_history_instructions',
]);
const arrays = new Set(['alternate_greetings', 'group_only_greetings']);
export const scriptKeys = ['regex_scripts', 'scripts', 'tavern_helper', 'TavernHelper'];
export function editable({ kind, path }) {
    let p = path
        .split('/')
        .slice(1)
        .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'));
    if (p.some((s) => ['__proto__', 'constructor', 'prototype'].includes(s))) return;
    if (kind === 'card' && p[0] === 'data') {
        if (p.length === 2 && fields.has(p[1])) return p.slice(1);
        if (p.length === 3 && arrays.has(p[1]) && /^\d+$/.test(p[2])) return p.slice(1);
    }
    if (kind === 'embedded' && p[0] === 'data' && p[1] === 'character_book') p = p.slice(2);
    else if (kind !== 'external') return;
    if (p.length === 3 && p[0] === 'entries' && p[2] === 'content') return p;
}
const executable =
    /(?:[<>]|\{\{|\}\}|(?:https?|javascript|data|file):|www\.|\/\/|\/[a-z]|\x60|(?:eval|fetch|triggerSlash|executeSlashCommands|getvar|setvar)\s*\(|_\.\w+\s*\()/i;
const tokens = (text) =>
    text.match(
        /\{\{[\s\S]*?\}\}|<[^>]*>|https?:\/\/[^\s]+|_\.\w+\([^)]*\)|\/[a-z]\w*|(?:getvar|setvar|fetch|triggerSlash|eval|executeSlashCommands)\s*\([^)]*\)|stat_data(?:\.[\w\u3400-\u9fff]+|\[[^\]]+\])+|"path"\s*:\s*"[^"]+"/gi,
    ) ?? [];
export function spliceText(text, changes) {
    if (/<script\b|<%|javascript:|<UpdateVariable\b|<JSONPatch\b/i.test(text))
        throw Error('含脚本或变量控制块的字段不能局部改写');
    let result = '',
        cursor = 0;
    for (const { start, end, value } of [...changes].sort((a, b) => a.start - b.start)) {
        if (
            !Number.isInteger(start) ||
            !Number.isInteger(end) ||
            start < cursor ||
            start >= end ||
            end > text.length
        )
            throw Error('修改区间重叠或越界');
        if (typeof value !== 'string' || value.length > 8000 || executable.test(value))
            throw Error('替换仅允许普通文本');
        const split = (i) =>
            i > 0 && /[\uD800-\uDBFF]/.test(text[i - 1]) && /[\uDC00-\uDFFF]/.test(text[i] ?? '');
        if (split(start) || split(end)) throw Error('不能拆分字符');
        result += text.slice(cursor, start) + value;
        cursor = end;
    }
    result += text.slice(cursor);
    if (
        JSON.stringify(tokens(result)) !== JSON.stringify(tokens(text)) ||
        (executable.test(result) && !executable.test(text))
    )
        throw Error('修改影响宏、链接或脚本');
    return result;
}
function entryAction(entry, embedded, mode) {
    if (embedded) entry.enabled = false;
    else entry.disable = true;
    if (mode === 'disable') return;
    if (mode !== 'clear') throw Error('无效条目操作');
    entry.content = '';
    for (const k of ['keys', 'key', 'secondary_keys', 'keysecondary'])
        if (Object.hasOwn(entry, k)) entry[k] = [];
    for (const k of ['comment', 'name']) if (Object.hasOwn(entry, k)) entry[k] = '';
}
export function revise(snapshot, targets, actions) {
    const copy = structuredClone(snapshot);
    const { card, books } = copy;
    const changes = new Map(),
        changedBooks = new Set(),
        disabled = new Set(),
        diff = [];
    for (const [id, action] of actions) {
        const target = targets.get(id);
        if (!target) throw Error('未知修改');
        const { type, fragment } = target;
        if (type === 'ruby') card.extensions.RubyAnalyzer = standby();
        else if (type === 'scripts') {
            for (const key of scriptKeys) delete card.extensions[key];
        } else if (type === 'detach') delete card.extensions.world;
        else {
            const path = editable(fragment);
            if (!path) throw Error('字段只读');
            let parent =
                fragment.kind === 'card'
                    ? card
                    : fragment.kind === 'embedded'
                      ? card.character_book
                      : books.get(fragment.id);
            for (const key of path.slice(0, -1)) {
                if (!parent || !Object.hasOwn(parent, key)) throw Error('定位失效');
                parent = parent[key];
            }
            const field = path.at(-1);
            if (!Object.hasOwn(parent, field) || parent[field] !== fragment.text) throw Error('原文已变化');
            if (fragment.kind === 'external') changedBooks.add(fragment.id);
            if (type === 'entry') {
                if (field !== 'content' || disabled.has(parent)) throw Error('条目冲突');
                disabled.add(parent);
                entryAction(parent, fragment.kind === 'embedded', action.mode);
            } else if (type === 'text') {
                const key = JSON.stringify([fragment.kind, fragment.id, path]);
                if (!changes.has(key)) changes.set(key, { parent, field, edits: [] });
                changes.get(key).edits.push({ start: target.start, end: target.end, value: action.value });
            } else throw Error('操作不受支持');
        }
        diff.push({
            id,
            mode: action.mode ?? type,
            oldSize: target.end - target.start || fragment?.text.length || 0,
            newSize: action.value?.length ?? 0,
        });
    }
    for (const { parent, field, edits } of changes.values()) {
        if (disabled.has(parent)) throw Error('同一条目不能同时改写和停用');
        parent[field] = spliceText(parent[field], edits);
    }
    return { copy, diff, changedBooks };
}

// No stale V1 mirror or original PNG metadata in exports.
export function cardFile(card) {
    const data = structuredClone(card);
    for (const key of [...fields, 'creator', 'character_version']) data[key] ??= '';
    data.tags ??= [];
    data.alternate_greetings ??= [];
    data.extensions ??= {};
    if (data.character_book) data.character_book.extensions ??= {};
    if (
        !data.name ||
        !Array.isArray(data.tags) ||
        !Array.isArray(data.alternate_greetings) ||
        (data.character_book && !Array.isArray(data.character_book.entries))
    )
        throw Error('卡片格式不支持');
    return { spec: 'chara_card_v2', spec_version: '2.0', data };
}
