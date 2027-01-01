import { levels } from './profiles.js';

// ASCII folding preserves UTF-16 offsets even for inputs such as İ or emoji.
const fold = (value) => value.replace(/[A-Z]/g, (c) => c.toLowerCase());
export function detector(rules) {
    const ordered = Object.keys(levels);
    const patterns = rules
        .map((rule) => ({ rule, terms: [...new Set(rule.hints.map(fold))] }))
        .sort((a, b) => ordered.indexOf(a.rule.severity) - ordered.indexOf(b.rule.severity));
    return function* detect(fragment) {
        const text = fold(fragment.text);
        for (const { rule, terms } of patterns) {
            const seen = new Set();
            for (const term of terms) {
                if (!term) continue;
                for (let start = text.indexOf(term); start >= 0; start = text.indexOf(term, start + 1)) {
                    const end = start + term.length;
                    if (
                        (rule.id === 'breach' || rule.id === 'T037') &&
                        term === 'ntr' &&
                        (/[a-z]/.test(text[start - 1] ?? '') || /[a-z]/.test(text[end] ?? ''))
                    )
                        continue;
                    const key = start + '-' + end;
                    if (!seen.has(key)) yield { rule, fragment, start, end };
                    seen.add(key);
                }
            }
        }
    };
}

export function locationOf({ fragment: f, start, end }) {
    const book =
        f.uid == null
            ? ''
            : ' · UID ' + f.uid + ' · ' + (f.disabled ? '已禁用' : f.condition) + ' · ' + f.keys;
    return [
        { card: '角色卡', embedded: '内嵌书', external: '外部书' }[f.kind],
        f.id + book,
        f.path,
        '[' + start + ', ' + end + ')',
        '版本 ' + f.version,
    ].join(' · ');
}
