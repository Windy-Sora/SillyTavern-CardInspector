// Portable definitions contain data only. Local records add an opaque ID.
export const limits = { name: 80, author: 80, description: 500, instruction: 12000, output: 4000 };
export const defaults = { citations: false, collapsed: true, maxOutputTokens: 8192, language: 'auto' };
export const capacity = 100;
export class SpecialistError extends Error {}
function requireValue(ok, message = '专项格式无效或包含不支持的字段。') {
    if (!ok) throw new SpecialistError(message);
}
export function fieldsOnly(value, keys) {
    requireValue(
        value &&
            typeof value === 'object' &&
            !Array.isArray(value) &&
            Object.keys(value).every((k) => keys.includes(k)),
    );
}
export function definition(data) {
    fieldsOnly(data, [...Object.keys(limits), 'options']);
    const result = {};
    for (const [key, max] of Object.entries(limits)) {
        const value = data[key] === undefined ? '' : data[key];
        requireValue(typeof value === 'string' && value.length <= max, '专项字段过长或类型错误。');
        result[key] = value.trim();
    }
    requireValue(result.name && result.instruction, '请填写专项名称和审查要求。');
    if (data.options !== undefined) fieldsOnly(data.options, Object.keys(defaults));
    const options = { ...defaults, ...data.options };
    requireValue(
        typeof options.citations === 'boolean' &&
            typeof options.collapsed === 'boolean' &&
            ['auto', 'zh', 'en'].includes(options.language),
    );
    requireValue(
        Number.isInteger(options.maxOutputTokens) &&
            options.maxOutputTokens >= 256 &&
            options.maxOutputTokens <= 32768,
        '输出上限须为 256 至 32768 的整数。',
    );
    return { ...result, options };
}
const folded = (s) => s.normalize('NFKC').toLowerCase();
const normalize = (s) => s.replace(/\r\n?/g, '\n').trim();
function fingerprint({ instruction, output, options }) {
    return JSON.stringify([
        normalize(instruction),
        normalize(output),
        options.language,
        options.maxOutputTokens,
        options.citations,
    ]);
}
export function conflict(items, value, except) {
    const others = items.filter((i) => i.id !== except);
    const same = others.find((i) => fingerprint(i.value) === fingerprint(value));
    const named = others.find((i) => folded(i.value.name) === folded(value.name));
    return { same, named };
}
export function readLibrary(data) {
    if (data === undefined) return [];
    fieldsOnly(data, ['version', 'items']);
    requireValue(data.version === 1 && Array.isArray(data.items) && data.items.length <= capacity);
    const items = [];
    for (const item of data.items) {
        fieldsOnly(item, ['id', 'value']);
        requireValue(
            typeof item.id === 'string' &&
                item.id.length > 0 &&
                item.id.length <= 96 &&
                !items.some((i) => i.id === item.id),
        );
        const value = definition(item.value);
        const { same, named } = conflict(items, value);
        requireValue(!same && !named);
        items.push({ id: item.id, value });
    }
    return items;
}
export function saveItem(items, draft, id) {
    const value = definition(draft);
    const { same, named } = conflict(items, value, id);
    requireValue(!same, '相同审查要求和输出设置已存在。');
    requireValue(!named, '专项名称已存在，请换个名字。');
    if (id !== undefined) {
        requireValue(items.some((i) => i.id === id));
        return items.map((i) => (i.id === id ? { id, value } : i));
    }
    requireValue(items.length < capacity, '专项列表已满。');
    const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
        v.toString(16).padStart(2, '0'),
    ).join('');
    return [...items, { id: key, value }];
}
export function availableName(items, name) {
    let candidate = name;
    for (let i = 2; items.some((it) => folded(it.value.name) === folded(candidate)); i++)
        candidate = name.slice(0, 72) + ' (' + i + ')';
    return candidate;
}
export function searchItems(items, query) {
    const q = folded(query.trim());
    return items.filter(({ value }) => Object.keys(limits).some((key) => folded(value[key]).includes(q)));
}
