import { checkSize } from './capacity.js';
import { materialBatches } from './material-batches.js';

// Keep one original ID per packet. Split narrative only, never task definitions,
// flags or trigger lists. Each fragment carries its linked task context.
function pieces(material, limit) {
    const fields = material.fields ?? [];
    let index = -1,
        longest = 0;
    fields.forEach(([key, value], i) => {
        if (
            (material.id.startsWith('F') || key === 'content') &&
            typeof value === 'string' &&
            value.length > longest
        ) {
            index = i;
            longest = value.length;
        }
    });
    if (index < 0) checkSize(JSON.stringify(material).length + 1, limit);
    const [key, body] = fields[index];
    const part = (text, segment) => ({
        ...material,
        segment,
        fields: fields.map((pair, i) => (i === index ? [key, text] : pair)),
    });
    const room = limit - JSON.stringify(part('', 16)).length - 4;
    checkSize(128, room);
    const chunks = [];
    let start = 0;
    while (start < body.length) {
        checkSize(chunks.length + 1, 16, 'batches');
        let end = Math.min(body.length, start + room);
        while (JSON.stringify(body.slice(start, end)).length > room)
            end = start + Math.floor((end - start) * 0.85);
        if (end < body.length) {
            const boundary = Math.max(...['\n', '。', '. '].map((mark) => body.lastIndexOf(mark, end - 1)));
            if (boundary > start + (end - start) * 0.72) end = boundary + 1;
            if (/[\uD800-\uDBFF]/.test(body[end - 1])) end--;
        }
        const fragment = part(body.slice(start, end), chunks.length + 1);
        checkSize(JSON.stringify(fragment).length + 1, limit);
        chunks.push(fragment);
        start = end;
    }
    return chunks;
}

export function specialistGroups(units, materials, limit) {
    const byId = new Map(materials.map((m) => [m.id, m]));
    const size = (id) => JSON.stringify(byId.get(id)).length + 1;
    const groups = [];
    const removed = new Set();
    for (const u of units) {
        if (size(u.id) + 1 <= limit) continue;
        const linked = units.filter((t) => t.links.includes(u.id));
        const context = new Set([...u.links, ...linked.flatMap((t) => [t.id, ...t.links])]);
        context.delete(u.id);
        const room = limit - 1 - [...context].reduce((n, id) => n + size(id), 0);
        checkSize(1, room);
        for (const piece of pieces(byId.get(u.id), room)) {
            groups.push([piece, ...[...context].map((id) => byId.get(id))]);
            checkSize(groups.length, 16, 'batches');
        }
        removed.add(u.id);
        for (const t of linked) removed.add(t.id);
    }
    const rest = units.filter((u) => !removed.has(u.id));
    for (const group of materialBatches(rest, materials, limit))
        groups.push(group.material.map((u) => byId.get(u.id)));
    checkSize(groups.length, 16, 'batches');
    return groups;
}
