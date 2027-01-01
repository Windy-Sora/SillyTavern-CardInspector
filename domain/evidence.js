// All offsets are UTF-16, half-open. Only punctuation and whitespace may differ.
const punctuation = new Map([
    ['，', ','],
    ['。', '.'],
    ['！', '!'],
    ['？', '?'],
    ['：', ':'],
    ['；', ';'],
    ['“', '"'],
    ['”', '"'],
    ['‘', "'"],
    ['’', "'"],
    ['（', '('],
    ['）', ')'],
]);
function normalize(text) {
    let value = '';
    const offsets = [];
    for (let i = 0; i < text.length; i++) {
        if (/\s/u.test(text[i])) continue;
        value += punctuation.get(text[i]) ?? text[i];
        offsets.push(i);
    }
    return { value, offsets };
}

export function locateQuote(text, quote) {
    if (typeof quote !== 'string' || !quote.trim() || quote.length > 500 || !quote.isWellFormed())
        return null;
    const index = text.indexOf(quote);
    if (index >= 0)
        return index === text.lastIndexOf(quote) ? { start: index, end: index + quote.length } : null;
    const { value, offsets } = normalize(text);
    const query = normalize(quote).value;
    const at = value.indexOf(query);
    if (!query || at < 0 || at !== value.lastIndexOf(query)) return null;
    return { start: offsets[at], end: offsets[at + query.length - 1] + 1 };
}

// A citation must address one occurrence, including when the same text occurs in several books.
export function resolveCitations(index, citations) {
    if (!Array.isArray(citations) || !citations.length || citations.length > 32) throw Error('证据数量无效');
    return citations.map((c) => {
        if (!Number.isSafeInteger(c?.ref) || !Number.isSafeInteger(c.part)) throw Error('引用编号无效');
        const source = index.sources[c.ref],
            part = index.parts[c.part];
        if (!source || !part || !part.refs.includes(c.ref)) throw Error('证据与来源不符');
        const span = locateQuote(part.text, c.quote);
        if (!span) throw Error('证据缺失或不唯一');
        const start = part.start + span.start,
            end = part.start + span.end;
        if (source.fragment.text.slice(start, end) !== part.text.slice(span.start, span.end))
            throw Error('来源已变更');
        return { fragment: source.fragment, ref: c.ref, start, end };
    });
}
