import { englishGroups, englishTags } from './tag-en.js';
import { entries, presets } from './tag-data.js';

export const choices = { like: '喜欢', accept: '能接受', warn: '提醒我', block: '绝对雷', ignore: '不关心' };
export const tags = entries.map(
    ([id, group, use, name, aliases, meaning, boundary, refs, clarify = false]) => ({
        id,
        group,
        use,
        name,
        aliases,
        meaning,
        boundary,
        refs,
        clarify,
    }),
);
// All entry points share the same protection, including explicit NTR and betrayal.
const relationshipBlocks = ['T037', 'T038', 'T041', 'T042', 'T045', 'T046'];
export const shortcuts = presets.map((preset) =>
    preset.plan ? { ...preset, warn: [...relationshipBlocks, ...preset.warn] } : preset,
);
export const relationshipPlans = shortcuts.filter((s) => s.plan);
const managedTags = new Set(relationshipPlans.flatMap((s) => [...s.like, ...s.warn]));
const legacyMulti = ['multiple', 'parallel'];
const byId = new Map(tags.map((t) => [t.id, t]));
// Reuse only equivalent local checks. Related and broader concepts stay distinct.
const legacy = {
    T015: 'femaleWorld',
    T041: 'third',
    T042: 'breach',
    T046: 'secrecy',
    T062: 'past',
    T065: 'briefHistory',
    T068: 'unresolved',
    T155: 'privacy',
    T217: 'branch',
    T221: 'tracking',
    T230: 'override',
};
export function tagName(id) {
    return byId.get(id)?.name;
}
// Resolve legacy IDs too, including checks supplied by the relationship safeguards.
export function tagGuidance(key) {
    const tag = byId.get(legacyTag(key) ?? key);
    return tag?.clarify ? tag.meaning + '。' + tag.boundary + '。' : undefined;
}
// Index only labels, aliases, groups and identifiers. Definitions contain exclusions
// and would return unrelated results (e.g. a tag explaining why something is not NTR).
function fold(text) {
    return text
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[’‘]/g, "'")
        .replace(/[‐‑‒–—_\-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function searchFields(fields) {
    const text = fields.join(' ');
    return { text, words: new Set(text.split(/[^a-z0-9]+/)) };
}

function queryTerms(input) {
    return input
        .split(' ')
        .filter(Boolean)
        .map((term) => ({
            term,
            whole: /^(?:[a-z]{1,3}|t\d{3}|[gi]\d+)$/u.test(term),
        }));
}

// Short acronyms like NTR must not match the middle of "control".
function matches({ text, words }, terms) {
    return terms.every(({ term, whole }) => (whole ? words.has(term) : text.includes(term)));
}

export function matchesTagText(query, fields) {
    return matches(searchFields(fields.filter(Boolean).map(fold)), queryTerms(fold(query)));
}

const index = tags.map((tag) => {
    const en = englishTags.get(tag.id);
    const names = [tag.id, tag.name, en?.name].filter(Boolean).map(fold);
    const aliases = [tag.aliases, en?.aliases, tag.refs.replaceAll('~', '')]
        .filter(Boolean)
        .flatMap((s) => s.split(/[,、]| (?=[gi]\d)/))
        .map(fold);
    const fields = [...names, ...aliases, fold(tag.group), fold(englishGroups[tag.group] ?? '')];
    if (tag.group === 'NTR与背叛') fields.push('牛头人', '绿帽');
    return { tag, names, aliases, ...searchFields(fields) };
});

export function searchTags(query, group = '', selected = null) {
    const input = fold(query);
    const terms = queryTerms(input);
    const exact = [],
        alias = [],
        other = [];
    for (const entry of index) {
        const { tag, names, aliases } = entry;
        if (group && tag.group !== group && englishGroups[tag.group] !== group) continue;
        if (selected && !selected[tag.id]) continue;
        if (!matches(entry, terms)) continue;
        if (input && names.includes(input)) exact.push(tag);
        else if (input && aliases.includes(input)) alias.push(tag);
        else other.push(tag);
    }
    return [...exact, ...alias, ...other];
}
export function readTags(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('标签偏好无效');
    const result = {};
    for (const [id, value] of Object.entries(input)) {
        if (!byId.has(id) || typeof value !== 'string' || !Object.hasOwn(choices, value))
            throw Error('未知标签或偏好');
        result[id] = value;
    }
    return result;
}
export function setTag(p, id, value) {
    if (!byId.has(id) || (value && !Object.hasOwn(choices, value))) throw Error('无效标签');
    p.tags ??= {};
    if (value) p.tags[id] = value;
    else delete p.tags[id];
    const pref = p.preferences[legacy[id]];
    if (pref) pref.enabled = false;
}
// Derive the selected plan from its rules so manual edits and imported profiles
// cannot leave a stale selection. Unrelated preferences do not affect the match.
export function currentRelationshipPlan(p) {
    if (p.allowances.open || legacyMulti.some((k) => p.preferences[k].enabled)) return;
    return relationshipPlans.find((s) => {
        if (
            p.allowances.harem !== (s.plan === 'harem') ||
            p.allowances.allFemale !== (s.plan === 'allFemale')
        )
            return false;
        for (const id of managedTags) {
            const choice = s.like.includes(id) ? 'like' : s.warn.includes(id) ? 'block' : undefined;
            if (p.tags[id] !== choice || (!choice && p.preferences[legacy[id]]?.enabled)) return false;
        }
        return true;
    });
}

function resetRelationship(p) {
    for (const id of managedTags) setTag(p, id, null);
    for (const key of legacyMulti) p.preferences[key].enabled = false;
    p.allowances.harem = false;
    p.allowances.allFemale = false;
    p.allowances.open = false;
}

export function applyShortcut(p, preset, builtins) {
    if (preset.plan) resetRelationship(p);
    else {
        for (const r of builtins) p.preferences[r.id].enabled = false;
        p.tags = {};
        for (const key of Object.keys(p.allowances)) p.allowances[key] = false;
    }
    for (const id of preset.like) setTag(p, id, 'like');
    for (const id of preset.warn) setTag(p, id, 'block');
    if (preset.like.includes('T025')) p.allowances.harem = true;
    if (preset.like.includes('T015')) p.allowances.allFemale = true;
}
// Aliases, search slang and VNDB IDs never become model input or literal risk matches.
export function compileTags(profile, existing, catalog, guarded) {
    const active = new Map(existing.map((r) => [r.id, r]));
    for (const [id, choice] of Object.entries(profile.tags ?? {})) {
        const tag = byId.get(id);
        const key = legacy[id] ?? id;
        if (guarded && ['breach', 'third'].includes(key) && choice !== 'block' && choice !== 'warn') continue;
        if (choice === 'ignore' || choice === 'accept') {
            active.delete(key);
            continue;
        }
        const base = catalog.find((r) => r.id === key);
        const rule = {
            id: key,
            label: tag.name,
            category: tag.group,
            hints: base?.hints ?? [tag.name],
            severity: choice === 'like' ? 'info' : choice,
            definition: tagGuidance(key) ?? tag.meaning,
        };
        if (key === 'T063' || key === 'T064') rule.definition += '。' + tag.boundary + '。';
        if (choice === 'like') rule.positive = true;

        if (key === 'briefHistory') {
            const { subject, time, count, window } = profile.history;
            rule.definition += [subject, time, count ? '至少 ' + count + ' 位不同对象' : '', window]
                .filter(Boolean)
                .map((x) => '。' + x)
                .join('');
        }
        active.set(key, rule);
    }
    return [...active.values()];
}
export function legacyTag(key) {
    return Object.keys(legacy).find((id) => legacy[id] === key);
}
