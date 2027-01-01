// Keep short context intact even when the extractor misses a fact in a long batch.
const identity = /同名|同姓|并非同一|不是同一|另一个|化名|别名|又名|同一个人/;
const terms = /同意|约定|许可|授权|承诺|撤销|解除|失效|拒绝|唯一|只允许|例外|限于|仅限|知情/;

export function reachability(source) {
    const reads = source.links.filter((l) => l.role === 'prompts' && l.enabled);
    if (!reads.length && source.disabled && source.links.some((l) => l.enabled && l.role === 'inputs'))
        return 'uncertain';
    if (!reads.length) return source.disabled ? 'inactive' : 'text';
    if (reads.some((l) => !l.manual && !l.gated && !l.outputDisabled)) return 'scheduled';
    if (reads.every((l) => l.outputDisabled)) return 'uncertain';
    if (reads.every((l) => l.manual)) return 'manual';
    return 'conditional';
}

export function retainContext(index, parts, observations) {
    const out = [...observations];
    for (const p of parts) {
        if (p.text.length > 400) continue;
        const sources = p.sources.filter(
            (s) =>
                s.field === 'content' ||
                s.field === 'description' ||
                s.field === 'scenario' ||
                s.field === 'personality' ||
                s.links.some((l) => l.role === 'prompts'),
        );
        for (const source of sources) {
            if (observations.some((f) => f.source.ref === source.ref && f.text === p.text)) continue;
            const [span] = index.resolve([{ part: p.part, ref: source.ref, quote: p.text }]);
            out.push({ span, text: p.text, source, route: 'shared', actor: '', target: '' });
        }
    }
    return out;
}

export function contextFor(facts) {
    const distinct = [],
        agreements = [],
        tasks = [];
    for (const fact of facts) {
        const { id, text, source } = fact;
        if (identity.test(text)) distinct.push(id);
        if (terms.test(text)) agreements.push(id);
        const mode = reachability(source);
        if (mode !== 'text') tasks.push({ ref: id, mode });
    }
    return { distinct, agreements, tasks };
}
