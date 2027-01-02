import { evidenceTexts } from './specialist-evidence.js';

// Independent of topic vocabulary and model output. In repetitive books,
// prefer sentences whose character pairs are rare elsewhere in the batch.
// Count once per material to avoid rewarding long, repeated boilerplate.
function pairs(text) {
    const chars = Array.from(text.toLowerCase().replace(/[\s\p{P}\p{N}]/gu, ''));
    const result = new Set();
    for (let i = 1; i < chars.length; i++) result.add(chars[i - 1] + chars[i]);
    return result;
}
export function eligibleSources(materials) {
    const active = new Set(materials.flatMap((m) => m.prompts ?? []));
    return new Map(
        materials.filter((m) => m.fields && (!m.disabled || active.has(m.id))).map((m) => [m.id, m]),
    );
}
export function sampleIndependent(sources, omit, limit = 3) {
    const freq = new Map(),
        pool = [];
    for (const [id, m] of sources) {
        const fields = evidenceTexts(m);
        const grams = pairs(fields.join('\n'));
        for (const k of grams) freq.set(k, (freq.get(k) ?? 0) + 1);
        if (omit.has(id)) continue;
        for (const body of fields) {
            if (body.length < 32) continue;
            for (const match of body.matchAll(/[^。！？；\n.!?;]{1,128}/gu)) {
                const excerpt = match[0].trim().replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '');
                if (excerpt.length >= 8) pool.push({ id, excerpt });
            }
        }
    }
    const best = new Map();
    for (const { id, excerpt } of pool) {
        const grams = pairs(excerpt);
        let total = 0;
        for (const k of grams) total += 1 / (freq.get(k) ?? 1);
        const score = total / Math.sqrt(grams.size + 8);
        if (score > (best.get(id)?.score ?? 0)) best.set(id, { id, excerpt, score });
    }
    const ranked = [...best.values()].sort((a, b) => b.score - a.score);
    const selected = [],
        seen = new Set();
    for (const row of ranked) {
        if (seen.has(row.excerpt)) continue;
        selected.push([row.id, row.excerpt]);
        seen.add(row.excerpt);
        if (selected.length === limit) break;
    }
    return selected;
}

// Only accept exact anchors in original narrative fields. Never forward
// free-form model text as review instructions or access another batch.
export function nominations(sources, raw) {
    if (!Array.isArray(raw)) return [];
    const found = new Map();
    for (const pair of raw.slice(0, 3)) {
        if (!Array.isArray(pair) || pair.length !== 2) continue;
        const [id, quote] = pair,
            source = sources.get(id);
        if (
            !source ||
            typeof quote !== 'string' ||
            quote.trim().length < 4 ||
            quote.length > 96 ||
            found.has(id)
        )
            continue;
        if (evidenceTexts(source).some((t) => t.includes(quote))) found.set(id, quote);
    }
    return [...found];
}
