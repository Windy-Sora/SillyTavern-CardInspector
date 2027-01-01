import { passages } from './coverage.js';
import { decisionMessages, rankedPassages, selectPassages } from './decision.js';

const size = (value) => JSON.stringify(value).length;
const maxPassages = 96;

// JSON array brackets already exist. Charge a comma only after the first
// element, and charge each field and source wrapper only once.
export function budgetPacket(units, hits, rules, limit, language = 'zh') {
    const packet = passages(units);
    const { materials, spans } = packet;
    const tasks = materials.filter((m) => !m.fields);
    const envelope = decisionMessages({ items: tasks, partial: true }, rules, 'avoid', null, language);
    let remaining = limit - envelope.reduce((sum, m) => sum + m.content.length, 0);
    const index = new Map();
    for (const source of materials) {
        for (const field of source.fields ?? []) {
            for (const line of field[1]) index.set(line[0], { source, field, line });
        }
    }
    const sources = new Set(),
        fields = new Set(),
        keep = new Set();
    for (const id of rankedPassages(spans, hits)) {
        if (keep.size === maxPassages || remaining <= 0) break;
        const { source, field, line } = index.get(id);
        let cost = size(line);
        if (fields.has(field)) cost++;
        else {
            cost += size([field[0], []]);
            if (sources.has(source)) cost++;
            else cost += size({ ...source, fields: [] }) + Number(tasks.length + sources.size > 0);
        }
        // A complete packet changes "partial":true to "partial":false.
        if (keep.size + 1 === spans.size) cost++;
        if (cost > remaining) continue;
        keep.add(id);
        sources.add(source);
        fields.add(field);
        remaining -= cost;
    }
    return selectPassages(packet, keep);
}
