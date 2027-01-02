// OR triggers are unordered. Equal prefix multisets share a suffix list.
// Keep the original fragments in the index; only the transport view changes.
export const triggerInstruction =
    'triggerProducts按原字段列出触发词。每组[前缀列表,后缀列表]表示所有前缀与所有后缀直接拼接的组合，仅用于判断触发条件，不能当作剧情证据。';
export function factorKeys(keys) {
    const frequencies = new Map();
    const threshold = Math.max(4, Math.floor(Math.sqrt(keys.length)));
    function cuts(key) {
        const indexes = [];
        for (let i = Math.max(1, key.length - 32); i < key.length; i++)
            if (!/[\uDC00-\uDFFF]/.test(key[i])) indexes.push(i);
        return indexes;
    }
    for (const key of keys)
        for (const i of cuts(key)) {
            const suffix = key.slice(i);
            frequencies.set(suffix, (frequencies.get(suffix) ?? 0) + 1);
        }
    const bySuffix = new Map();
    for (const key of keys) {
        const i = cuts(key).find((i) => frequencies.get(key.slice(i)) >= threshold) ?? key.length;
        const suffix = key.slice(i);
        if (!bySuffix.has(suffix)) bySuffix.set(suffix, []);
        bySuffix.get(suffix).push(key.slice(0, i));
    }
    const products = new Map();
    for (const [suffix, prefixes] of bySuffix) {
        const id = JSON.stringify(prefixes.sort());
        if (!products.has(id)) products.set(id, [prefixes, []]);
        products.get(id)[1].push(suffix);
    }
    return [...products.values()];
}
export function compactTriggers(units) {
    let count = 0;
    for (const u of units) {
        if (u.kind !== 'entry' || !u.sources.some((s) => s.meta.field === 'content')) continue;
        const groups = new Map();
        for (const { fragment: f } of u.sources)
            if (f.triggerBatch) {
                const key = f.path.split('/').at(-2);
                if (!groups.has(key)) groups.set(key, []);
                groups.get(key).push(...f.text.split('\n'));
            }
        if (!groups.size) continue;
        const products = Object.fromEntries([...groups].map(([k, keys]) => [k, factorKeys(keys)]));
        const sources = u.sources.filter((s) => !s.fragment.triggerBatch);
        const data = {
            ...u.data,
            fields: sources.map((s) => [s.meta.field, s.fragment.text]),
            triggerProducts: products,
        };
        if (JSON.stringify(data).length >= JSON.stringify(u.data).length) continue;
        u.data = data;
        u.sources = sources;
        for (const keys of groups.values()) count += keys.length;
    }
    return count;
}
