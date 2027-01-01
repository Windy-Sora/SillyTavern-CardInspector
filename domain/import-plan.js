import { cardFile } from './revision.js';

function requireValid(ok, message) {
    if (!ok) throw Error(message);
}

export function parseCopy(text) {
    let file;
    try {
        file = JSON.parse(text);
    } catch {
        throw Error('无法解析 JSON 文件');
    }
    requireValid(
        ['chara_card_v2', 'chara_card_v3'].includes(file?.spec) && file.data,
        '请选择酒馆 V2 或 V3 角色卡 JSON',
    );
    return { card: file.data, books: new Map() };
}

function validateData(card) {
    requireValid(
        typeof card?.name === 'string' &&
            card.name.trim() &&
            typeof card.description === 'string' &&
            typeof card.first_mes === 'string',
        '角色卡缺少名称、描述或开场',
    );
    const ext = card.extensions ?? {};
    requireValid(typeof ext === 'object' && !Array.isArray(ext), '扩展格式无效');
    requireValid(
        !ext.risuai?.additionalAssets && !ext.risuai?.emotions,
        '请先移除额外资源，避免宿主写入其他文件',
    );
    requireValid(!ext.world || typeof ext.world === 'string', '主书绑定格式无效');
    requireValid(!Object.hasOwn(card, '__proto__') && !Object.hasOwn(ext, '__proto__'), '扩展字段无效');
}

function validateBook(book) {
    const entries = book?.entries;
    requireValid(entries && typeof entries === 'object' && !Array.isArray(entries), '世界书条目格式无效');
    for (const [key, item] of Object.entries(entries)) {
        requireValid(
            /^(0|[1-9]\d*)$/.test(key) &&
                Number.isSafeInteger(+key) &&
                String(item?.uid) === key &&
                typeof item.content === 'string' &&
                Array.isArray(item.key),
            '世界书 UID 或条目无效',
        );
    }
}

function convertEmbedded(raw, convert) {
    requireValid(Array.isArray(raw?.entries), '内嵌书格式无效');
    const ids = new Set();
    for (const [i, entry] of raw.entries.entries()) {
        const id = entry?.id === undefined ? i : entry.id;
        requireValid(Number.isSafeInteger(id) && id >= 0 && !ids.has(id), '内嵌书 UID 重复或无效');
        requireValid(
            Array.isArray(entry.keys) && typeof entry.content === 'string',
            '内嵌书正文或关键词格式无效',
        );
        ids.add(id);
    }
    const book = convert(structuredClone(raw));
    validateBook(book);
    requireValid(Object.keys(book.entries).length === ids.size, '世界书转换丢失条目');
    for (const [i, e] of raw.entries.entries()) {
        const item = book.entries[e.id ?? i];
        requireValid(
            item?.content === e.content && same(item.key, e.keys) && item.disable === !e.enabled,
            '转换改变了正文、启用状态或关键词',
        );
    }
    return book;
}

// Generated identifiers only. The user's original card, book names and keys never become write destinations.
export function prepareCopy(input, token, convert) {
    requireValid(/^[a-f0-9]{24}$/.test(token), '副本编号无效');
    const { card, books } = structuredClone(input);
    validateData(card);
    const file = cardFile(card);
    const data = file.data;
    const safe = card.name
        .normalize('NFC')
        .replace(/-CI-[a-f0-9]{24}$/, '')
        .replace(/[^\p{L}\p{N}_·-]/gu, '');
    const base = Array.from(safe).slice(0, 32).join('') || 'Card';
    data.name = base + '-CI-' + token;
    const main = data.extensions.world;
    if (main && !books.has(main)) throw Error('原主书未提供。请在工作台选中该书，或先解除旧绑定再导入。');
    const copies = [];
    function append(book, primary) {
        validateBook(book);
        const name = 'CI-' + token + '-' + (copies.length + 1);
        const content = JSON.parse(JSON.stringify({ ...book, name }));
        // The host spreads entry properties over the selected world's identifier.
        for (const item of Object.values(content.entries)) delete item.world;
        if (content.originalData && typeof content.originalData === 'object')
            content.originalData.name = name;
        copies.push({ name, content, primary });
        if (primary) data.extensions.world = name;
    }
    delete data.extensions.world;
    if (main) append(books.get(main), true);
    else if (data.character_book) append(convertEmbedded(data.character_book, convert), true);
    for (const [key, book] of books) if (key !== main) append(book, false);
    if (data.character_book)
        data.character_book.name = main ? 'CI-' + token + '-embedded' : data.extensions.world;
    data.extensions.fav = false;
    const warnings = [];
    if (!copies.length) warnings.push('没有主书或内嵌书，只创建角色。');
    if (main && data.character_book) warnings.push('主书使用独立外部副本。内嵌书另保留，不会重复绑定。');
    if (copies.some((b) => !b.primary)) warnings.push('附加书只创建副本，不自动改写引用或启用全局书。');
    const ext = data.extensions;
    if (
        ext.RubyAnalyzer?.presets?.some?.(
            (p) => p?.tasks?.length || p?.director?.enabled || p?.startupTask?.enabled,
        ) ||
        ext.regex_scripts?.length ||
        ext.tavern_helper ||
        ext.scripts
    )
        warnings.push('含插件或脚本配置，使用前请核实来源与行为。');
    return { file, copies, warnings };
}

export function same(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
        return false;
    const keys = Object.keys(a);
    return (
        keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))
    );
}
