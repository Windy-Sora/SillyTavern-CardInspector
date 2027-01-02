// Request-local dictionary. No references cross a batch boundary, and no
// changes are made to the evidence index or the pre-compression batch budget.
const instruction =
    'triggerSets是等价的触发词简写。按原字段，每项[模板编号,名称列表]引用triggerTemplates中同编号的[前缀式列表,后缀列表]。每个名称依次拼接为 左+名称+右+后缀（前缀式为[左,右]），取所有组合。名称仅用于触发，不能当剧情证据。';

// Quoted aliases reveal reusable stems even if a bare alias never appears
// alone. Ambiguous or unmatched products are kept in their original form.
function describe([prefixes, suffixes]) {
    const aliases = new Set();
    for (const p of prefixes) {
        const match = /^(['"])([^'"]{1,128})\1/u.exec(p);
        if (match) aliases.add(match[2]);
    }
    if (!aliases.size || aliases.size > 64) return;
    const names = [...aliases].sort((a, b) => b.length - a.length);
    const shapes = new Map(names.map((n) => [n, []]));
    for (const prefix of prefixes) {
        const name = names.find((n) => prefix.includes(n));
        if (!name) return;
        const pos = prefix.indexOf(name);
        shapes.get(name).push([prefix.slice(0, pos), prefix.slice(pos + name.length)]);
    }
    const groups = new Map();
    for (const [name, shape] of shapes) {
        const key = JSON.stringify([
            shape.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])),
            suffixes,
        ]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(name);
    }
    return groups;
}

export function shareTriggers(messages) {
    const user = messages.find((m) => m.role === 'user');
    const system = messages.find((m) => m.role === 'system');
    if (!system || !user?.content.includes('"triggerProducts":')) return messages;
    const payload = JSON.parse(user.content);
    if (!Array.isArray(payload.materials)) return messages;
    const templates = new Map();
    for (const material of payload.materials) {
        if (!material.triggerProducts) continue;
        const sets = {};
        for (const [field, products] of Object.entries(material.triggerProducts)) {
            const kept = [];
            for (const product of products) {
                const groups = describe(product);
                if (!groups) {
                    kept.push(product);
                    continue;
                }
                for (const [key, names] of groups) {
                    if (!templates.has(key)) templates.set(key, templates.size);
                    (sets[field] ??= []).push([templates.get(key), names]);
                }
            }
            if (kept.length) material.triggerProducts[field] = kept;
            else delete material.triggerProducts[field];
        }
        if (!Object.keys(material.triggerProducts).length) delete material.triggerProducts;
        if (Object.keys(sets).length) material.triggerSets = sets;
    }
    if (!templates.size) return messages;
    const content = JSON.stringify({
        triggerTemplates: [...templates.keys()].map((k) => JSON.parse(k)),
        ...payload,
    });
    if (content.length + instruction.length >= user.content.length) return messages;
    return messages.map((m) =>
        m === user ? { ...m, content } : m === system ? { ...m, content: m.content + instruction } : m,
    );
}
