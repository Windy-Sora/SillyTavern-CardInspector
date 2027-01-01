import { providers, cleanConfig } from './providers.js';

export const builtins = [
    ['current', '跟随酒馆当前连接'],
    ['auto', '自动 · 优先 DeepSeek'],
];
const builtin = (id) => builtins.some(([key]) => key === id);
export function connectionName({ source, name, url }) {
    return name || (source === 'custom' ? new URL(url).host : providers[source]);
}
export function connectionTitle(item) {
    return connectionName(item) + ' · ' + item.model;
}
function normalize(item) {
    const { source, id } = item;
    if (typeof id !== 'string' || !id || builtin(id) || id === 'add') throw Error('连接编号无效');
    const name = item.name?.trim() ?? '';
    if (name.length > 80) throw Error('连接名称最多 80 字');
    return { id, name, source, ...cleanConfig(source, item) };
}
function validate({ version, items, selected }) {
    if (version !== 1 || !Array.isArray(items)) throw Error('连接库版本或格式不兼容');
    const list = items.map(normalize);
    if (new Set(list.map((i) => i.id)).size !== list.length) throw Error('连接编号重复');
    if (!builtin(selected) && !list.some((i) => i.id === selected)) throw Error('所选连接不存在');
    return { version, items: list, selected };
}
// Read-only migration: retain the previously selected transport until an explicit change.
export function readConnections(settings) {
    if (settings.cardInspectorLinks != null) return validate(settings.cardInspectorLinks);
    const selected = settings.cardInspectorKeyId ?? 'auto';
    const items = Object.entries(settings.cardInspectorConnections ?? {}).map(([source, config]) => ({
        ...config,
        id: 'api:' + source,
        source,
    }));
    if (!builtin(selected) && !selected.startsWith('api:'))
        items.push({ id: selected, source: 'deepseek', model: 'deepseek-flash', keyId: selected });
    return validate({ version: 1, items, selected });
}
export function selectConnection(state, id) {
    return validate({ ...state, selected: id });
}
export function putConnection(state, input) {
    const id =
        input.id ??
        'link-' +
            Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
                v.toString(16).padStart(2, '0'),
            ).join('');
    const entry = normalize({ ...input, id });
    if (input.id && !state.items.some((item) => item.id === id)) throw Error('连接已被删除');
    const duplicate = state.items.some(
        (item) => item.id !== id && connectionTitle(item) === connectionTitle(entry),
    );
    if (duplicate) {
        if (entry.name) throw Error('已有相同名称和模型，请换一个连接名称');
        const base = connectionName(entry).slice(0, 70);
        for (
            let n = 2;
            state.items.some((item) => item.id !== id && connectionTitle(item) === connectionTitle(entry));
            n++
        )
            entry.name = base + ' (' + n + ')';
    }
    return validate({
        ...state,
        selected: input.id ? state.selected : id,
        items: input.id
            ? state.items.map((item) => (item.id === id ? entry : item))
            : [...state.items, entry],
    });
}
export function deleteConnection(state, id) {
    if (!state.items.some((item) => item.id === id)) throw Error('连接不存在');
    return validate({
        ...state,
        items: state.items.filter((item) => item.id !== id),
        selected: state.selected === id ? 'current' : state.selected,
    });
}
