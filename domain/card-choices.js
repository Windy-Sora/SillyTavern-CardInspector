const storageKey = 'card-inspector.card-choices.v1';
const validName = (s) => typeof s === 'string' && s.length > 0 && s.length <= 1024;

// Keep only explicit picks. A newly linked book must still be discovered on untouched cards.
export function cardChoices(storage) {
    let recent = [],
        saved = [];
    try {
        const data = JSON.parse(storage?.getItem(storageKey) ?? '{}');
        if (Array.isArray(data.recent)) recent = data.recent.filter(validName).slice(0, 20);
        if (Array.isArray(data.saved))
            saved = data.saved
                .filter(
                    (s) =>
                        validName(s?.avatar) &&
                        typeof s.embedded === 'boolean' &&
                        Array.isArray(s.books) &&
                        s.books.every(validName),
                )
                .slice(0, 50);
    } catch {
        /* Broken preferences must not block a scan. */
    }
    function persist() {
        try {
            storage?.setItem(storageKey, JSON.stringify({ recent, saved }));
        } catch {
            /* Session-only preferences when account storage is unavailable. */
        }
    }
    return {
        recent: () => recent.slice(),
        pick(id) {
            recent = [id, ...recent.filter((x) => x !== id)].slice(0, 20);
            persist();
        },
        get(id, linked) {
            const choice = saved.find((x) => x.avatar === id);
            if (choice && choice.linked === (linked || ''))
                return { avatar: id, books: [...choice.books], embedded: choice.embedded };
        },
        set(id, linked, state) {
            saved = saved.filter((x) => x.avatar !== id);
            if (state)
                saved.unshift({
                    avatar: id,
                    linked: linked || '',
                    books: [...state.books],
                    embedded: state.embedded,
                });
            saved = saved.slice(0, 50);
            persist();
        },
    };
}

const normalize = (s) =>
    s
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[\s._·-]/g, '');
export function matchingCards(cards, query, order, recent) {
    const text = normalize(query);
    const rank = new Map(recent.map((id, i) => [id, i]));
    const matches = [];
    for (const c of cards) {
        const label = normalize(c.label + ' ' + c.id);
        let pos = -1;
        for (const ch of text) {
            pos = label.indexOf(ch, pos + 1);
            if (pos < 0) break;
        }
        if (text && pos < 0) continue;
        const score = !text || label.startsWith(text) ? 0 : label.includes(text) ? 1 : 2;
        matches.push({ c, score });
    }
    const time = (c) => Number(order === 'added' ? c.added : c.lastChat) || 0;
    return matches
        .sort(
            (a, b) =>
                a.score - b.score ||
                (order === 'recent' ? (rank.get(a.c.id) ?? Infinity) - (rank.get(b.c.id) ?? Infinity) : 0) ||
                time(b.c) - time(a.c),
        )
        .map((m) => m.c);
}
