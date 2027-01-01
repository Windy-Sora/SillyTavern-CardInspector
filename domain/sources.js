import { inspectExtensions, supportsExtension } from './extensions.js';

const fields = [
    'name',
    'description',
    'personality',
    'scenario',
    'first_mes',
    'mes_example',
    'system_prompt',
    'post_history_instructions',
    'creator_notes',
    'alternate_greetings',
    'group_only_greetings',
    'tags',
];

export function extract({ kind, id, data, version }, deep = false, onEntry) {
    const fragments = [],
        notes = [],
        degraded = [],
        gaps = [];
    let entries = 0;
    function add(path, text, meta = {}) {
        if (Array.isArray(text)) {
            text.forEach((s, i) => add(path + '/' + i, s, meta));
        } else if (typeof text === 'string' && text.trim()) {
            fragments.push({ kind, id, version, path, text, ...meta });
        } else if (text != null && typeof text !== 'string') gaps.push('非文本字段');
    }
    if (kind === 'card') {
        for (const key of fields) add('/data/' + key, data[key]);
        add('/data/extensions/depth_prompt/prompt', data.extensions?.depth_prompt?.prompt);
        const extra = Object.keys(data.extensions ?? {}).filter(
            (k) =>
                !['world', 'depth_prompt', 'talkativeness', 'fav'].includes(k) &&
                !(deep && supportsExtension(k)),
        );
        if (extra.length) notes.push('存在未解析的卡扩展');
        if (deep) {
            const result = inspectExtensions({ kind, id, data, version });
            fragments.push(...result.fragments);
            degraded.push(...result.gaps);
        }
    } else {
        const base = kind === 'embedded' ? '/data/character_book/entries/' : '/entries/';
        if (!data?.entries || typeof data.entries !== 'object') gaps.push('条目列表无效');
        else
            for (const [key, item] of Object.entries(data.entries)) {
                if (typeof item?.content !== 'string') {
                    gaps.push('条目正文缺失');
                    continue;
                }
                entries++;
                const first = fragments.length;
                const meta = {
                    uid: String(item.uid ?? item.id ?? key),
                    disabled: item.disable === true || item.enabled === false,
                    condition: item.constant ? '常驻标记' : '触发条件待核',
                    keys: JSON.stringify(item.key ?? item.keys ?? []),
                    constant: item.constant === true,
                    preventRecursion: item.preventRecursion ?? item.extensions?.prevent_recursion ?? false,
                    excludeRecursion: item.excludeRecursion ?? item.extensions?.exclude_recursion ?? false,
                    regex: item.use_regex === true,
                    probability:
                        item.extensions?.useProbability === true ? item.extensions.probability : null,
                };
                for (const field of [
                    'content',
                    'comment',
                    'name',
                    'key',
                    'keys',
                    'keysecondary',
                    'secondary_keys',
                ]) {
                    add(
                        base + key.replaceAll('~', '~0').replaceAll('/', '~1') + '/' + field,
                        item[field],
                        meta,
                    );
                }
                onEntry?.(item, fragments.slice(first));
            }
        if (!entries) gaps.push('空书或条目不可用');
    }
    return { fragments, gaps, entries, notes, degraded };
}
