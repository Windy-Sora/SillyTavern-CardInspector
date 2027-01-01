// Normalize SillyTavern's character-book import defaults. Unknown fields remain
// part of the comparison. Never identify an entry by its UID or text alone.
const defaults = {
    key: [],
    keysecondary: [],
    comment: '',
    constant: false,
    selective: false,
    selectiveLogic: 0,
    position: 1,
    disable: false,
    // SillyTavern exports true for native keys even when the saved flag is absent.
    use_regex: true,
    probability: 100,
    useProbability: true,
    depth: 4,
    role: 0,
    excludeRecursion: false,
    preventRecursion: false,
    delayUntilRecursion: false,
    ignoreBudget: false,
    vectorized: false,
    group: '',
    groupOverride: false,
    groupWeight: 100,
    outletName: '',
    automationId: '',
    triggers: [],
    scanDepth: null,
    caseSensitive: null,
    matchWholeWords: null,
    useGroupScoring: null,
    sticky: null,
    cooldown: null,
    delay: null,
    matchPersonaDescription: false,
    matchCharacterDescription: false,
    matchCharacterPersonality: false,
    matchCharacterDepthPrompt: false,
    matchScenario: false,
    matchCreatorNotes: false,
};

function sorted(value) {
    if (Array.isArray(value)) return value.map(sorted);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
        Object.keys(value)
            .sort()
            .map((k) => [k, sorted(value[k])]),
    );
}

function signature(item) {
    const {
        uid,
        id,
        displayIndex,
        addMemo,
        enabled,
        keys,
        secondary_keys,
        insertion_order,
        extensions = {},
        ...fields
    } = item;
    const data = { ...defaults, ...fields };
    if (enabled === false) data.disable = true;
    if (keys != null) data.key = keys;
    if (secondary_keys != null) data.keysecondary = secondary_keys;
    if (insertion_order != null) data.order = insertion_order;
    if (data.position === 'before_char') data.position = 0;
    if (data.position === 'after_char') data.position = 1;
    const extra = Object.create(null);
    for (const [key, value] of Object.entries(extensions ?? {})) {
        if (key === 'display_index') continue;
        const name = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
        if (
            Object.hasOwn(defaults, name) &&
            !['key', 'keysecondary', 'disable', 'constant', 'comment', 'selective'].includes(name)
        ) {
            if (!Object.hasOwn(fields, name) || (typeof fields[name] === 'string' && name === 'position'))
                data[name] = value;
            else if (JSON.stringify(data[name]) !== JSON.stringify(value)) extra[key] = value;
        } else extra[key] = value;
    }
    return JSON.stringify(sorted([data, extra]));
}

// One-to-one across books. Two identical records inside one book may be intentional.
// Ruby resolves by prompt/reference key, so keep the exact key list and order.
export function bookCopies() {
    const groups = new Map(),
        copies = new Map(),
        duplicates = new Set();
    let count = 0;
    function beginBook() {
        const occurrences = new Map();
        return (item, fragments) => {
            if (!fragments.length) return;
            if (
                (item.key != null && item.keys != null) ||
                (item.keysecondary != null && item.secondary_keys != null)
            )
                return;
            const key = signature(item);
            const n = occurrences.get(key) ?? 0;
            occurrences.set(key, n + 1);
            if (!groups.has(key)) groups.set(key, []);
            const matches = groups.get(key);
            if (!matches[n]) {
                matches[n] = fragments;
                return;
            }
            const original = matches[n];
            if (original.length !== fragments.length || original.some((f, i) => f.text !== fragments[i].text))
                return;
            fragments.forEach((fragment, i) => {
                duplicates.add(fragment);
                const main = original[i];
                if (!copies.has(main)) copies.set(main, []);
                copies.get(main).push(fragment);
            });
            count++;
        };
    }
    return {
        beginBook,
        copies,
        duplicates,
        get count() {
            return count;
        },
    };
}
