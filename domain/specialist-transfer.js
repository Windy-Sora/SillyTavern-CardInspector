import {
    definition,
    fieldsOnly,
    saveItem,
    availableName,
    conflict,
    capacity,
    SpecialistError,
} from './specialists.js';
const header = { format: 'cardinspector-specialist', version: 1 };
export const byteLimit = 2 * 1024 * 1024;
function checkSize(text) {
    if (typeof text !== 'string' || new TextEncoder().encode(text).length > byteLimit)
        throw new SpecialistError('文件超过 2 MiB，请分批导出。');
}
export function exportItems(items) {
    const values = items.map((item) => definition(item.value));
    if (!values.length || values.length > capacity) throw new SpecialistError('请选择要导出的专项。');
    const text = JSON.stringify(
        { ...header, ...(values.length === 1 ? values[0] : { items: values }) },
        null,
        2,
    );
    checkSize(text);
    return text;
}
export function importItems(text) {
    checkSize(text);
    let raw;
    try {
        raw = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
        throw new SpecialistError('无法解析专项 JSON。');
    }
    if (raw?.format !== header.format || raw.version !== header.version)
        throw new SpecialistError('不支持的专项格式或版本。');
    const { format, version, ...value } = raw;
    if (!Object.hasOwn(value, 'items')) return [definition(value)];
    fieldsOnly(value, ['items']);
    if (!Array.isArray(value.items) || !value.items.length || value.items.length > capacity)
        throw new SpecialistError('专项数量须为 1 至 100 项。');
    return value.items.map(definition);
}
// Pure staging: the caller commits the entire preview in one settings write.
export function stageImport(existing, values, choices = []) {
    let items = existing;
    const rows = values.map((value, index) => {
        const { same, named } = conflict(items, value);
        if (same) return { action: 'duplicate', name: same.value.name };
        if (choices[index] === 'skip') return { action: 'skip', conflict: named };
        const replace = named && choices[index] === 'replace' && existing.includes(named);
        if (!replace && items.length >= capacity) return { action: 'full', conflict: named };
        const name = replace ? value.name : availableName(items, value.name);
        items = saveItem(items, { ...value, name }, replace ? named.id : undefined);
        return {
            name,
            action: replace ? 'replace' : named ? 'rename' : 'add',
            conflict: named,
            replaceable: existing.includes(named),
        };
    });
    return { items, rows, full: rows.some((r) => r.action === 'full') };
}
