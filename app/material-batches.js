import { checkSize } from './capacity.js';
import { passages } from '../domain/coverage.js';

// Keep original references and IDs. Context may repeat, targets never do.
// Global passage numbers are an upper bound on the digits needed in a batch.
export function materialBatches(units, materials, limit, maxTargets = Infinity) {
    const sizes = new Map(materials.map((m) => [m.id, JSON.stringify(m).length + 1]));
    const byId = new Map(units.map((u) => [u.id, u]));
    const context = units.filter(
        (u) => u.data.fields?.some(([k]) => k === 'description') && sizes.get(u.id) <= 12000,
    );
    const batches = [];
    let selected, targets, size;
    function reset() {
        selected = new Set();
        targets = [];
        size = 1;
    }
    function flush() {
        if (!targets.length) return;
        batches.push({ targets, material: units.filter((u) => selected.has(u)), size });
        reset();
    }
    reset();
    for (const u of units) {
        const required = [u, ...u.links.map((id) => byId.get(id))];
        const cost = () => required.reduce((n, v) => n + (selected.has(v) ? 0 : sizes.get(v.id)), size);
        if (targets.length >= maxTargets || cost() > limit) flush();
        checkSize(cost(), limit);
        targets.push(u);
        size = cost();
        for (const v of required) selected.add(v);
        for (const v of context)
            if (!selected.has(v) && size + sizes.get(v.id) <= limit) {
                selected.add(v);
                size += sizes.get(v.id);
            }
    }
    flush();
    checkSize(batches.length, 16, 'batches');
    return batches;
}

// Keep small books intact. Split dense books before reaching the transport ceiling
// so a local edit can leave other requests byte-identical.
export function adaptiveLimit(count, chars, compacted, maximum) {
    return count > 160 && (compacted || chars >= 120000) ? Math.min(160, maximum) : maximum;
}

export function auditBatches(units, limit, maxTargets) {
    const { materials } = passages(units);
    if (units.length <= maxTargets && JSON.stringify(materials).length <= limit) return null;
    return materialBatches(units, materials, limit, Math.min(80, maxTargets));
}
