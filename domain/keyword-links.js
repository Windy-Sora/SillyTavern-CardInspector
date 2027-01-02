// Literal candidates only. Never execute patterns supplied by a book.
// Group identical keys before matching and store a single example per directed pair.
export function keywordLinks(texts, { mode, priority, degraded, notes }) {
    if (mode === 'oneshot') return [];
    const quick = mode === 'avoid';
    const maxWork = quick ? 2000000 : 16000000;
    const maxEdges = quick ? 100 : 600;
    const entries = texts.filter((f) => f.uid != null && f.path.endsWith('/content'));
    const targets = new Map();
    // Singleton keys are common on large books. Allocate a set only on collision.
    const frequency = (value) => (value instanceof Set ? value.size : 1);
    for (const target of entries) {
        if (target.constant || target.disabled || target.excludeRecursion || target.probability === 0)
            continue;
        if (quick && !priority.has(target)) continue;
        const keys = JSON.parse(target.keys);
        for (const key of Array.isArray(keys) ? keys : [keys]) {
            if (typeof key !== 'string' || key.length < 2 || key.length > 120) continue;
            if (/^\/.+\/[gimsuy]*$/.test(key)) {
                notes.add('正则触发条件未执行');
                continue;
            }
            const prior = targets.get(key);
            if (!prior) targets.set(key, target);
            else if (prior instanceof Set) prior.add(target);
            else if (prior !== target) targets.set(key, new Set([prior, target]));
        }
    }
    const sources = entries.filter((f) => !f.disabled && !f.preventRecursion && f.probability !== 0);
    const edges = [];
    const seen = new Map();
    let work = 0;
    // Prefer specific triggers to ubiquitous ones before spending the budget.
    const groups = [...targets.keys()].sort(
        (a, b) => frequency(targets.get(a)) - frequency(targets.get(b)) || b.length - a.length,
    );
    for (const key of groups) {
        const group = targets.get(key);
        for (const source of sources) {
            work += source.text.length + 1;
            if (work > maxWork) {
                degraded.add('关键词比对已用完本地计算预算，仅展示部分关联');
                return edges;
            }
            const start = source.text.indexOf(key);
            if (start < 0) continue;
            if (!seen.has(source)) seen.set(source, new Set());
            const linked = seen.get(source);
            for (const target of group instanceof Set ? group : [group]) {
                if (source === target || linked.has(target)) continue;
                if (edges.length >= maxEdges) {
                    degraded.add('世界书关联较多，仅展示前 ' + maxEdges + ' 对');
                    return edges;
                }
                linked.add(target);
                edges.push({ source, target, start, end: start + key.length });
            }
        }
    }
    return edges;
}
