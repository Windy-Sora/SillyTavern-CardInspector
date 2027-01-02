// Static extraction only. No DOM, card-supplied regexes, template execution or resource loading.
const replacement = /^\/data\/extensions\/regex_scripts\/\d+\/replaceString$/;
const tag = /<\/?([a-z][\w:-]*)\b(?:[^"'>]|"[^"]*"|'[^']*')*>/iy;
const hidden = new Set([
    'script',
    'style',
    'iframe',
    'object',
    'svg',
    'canvas',
    'code',
    'pre',
    'head',
    'noscript',
]);
const navigation = new Set(['button', 'a', 'option', 'label', 'summary', 'nav']);
const inline = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'span', 'small', 'font', 'mark', 'sub', 'sup']);
const technical = /https?:\/\/\S+|\{\{(?!(?:user|char)\}\})[^{}]*\}\}|\$[0-9]+|&(?:#\d+|#x[\da-f]+|\w+);/gi;
const code =
    /(?:=>|\b(?:const|let|var|function|import|export)\s|\b(?:window|document|console|globalThis)\.|\b(?:token|password|api[_-]?key|authorization)\s*["']?\s*[:=]|\bsk-[a-z0-9_-]{10}|(?:^|[^}])}\s*$|[;{]\s*$)/i;
const label =
    /^(?:故人|前任|出轨|背叛|私会|隐藏牛线|ntr|出轨路线|返回|下一页|上一页|人物关系|关系图|跳转|home|previous|next|infidelity|cheating)$/i;
const event =
    /[。！？!?，,：:]|[她他你我与和被让瞒已曾将会向使跟在]|(?:开始|触发|约会|偷偷|交往|恋情|背着|私下|秘密|约定|违背|betray|affair|cheats?\b)/i;

// Preserve the mapping into the original replacement even across inline markup.
export function regexProse(fragment) {
    if (fragment.format !== 'regex' || !replacement.test(fragment.path)) return null;
    const raw = fragment.text;
    const parts = [],
        offsets = [];
    let cursor = 0,
        control = 0,
        separator = false,
        length = 0;
    function append(text, at) {
        const value = text.trim();
        if (!value || !/[\p{L}]/u.test(value)) return;
        if (control && (label.test(value) || (value.length <= 12 && !event.test(value)))) return;
        if (!separator && length && /[a-z0-9]$/i.test(parts.at(-1)) && /^[a-z0-9]/i.test(value)) {
            parts.push(' ');
            length++;
        }
        if (separator && length) {
            parts.push('\n');
            length++;
        }
        separator = false;
        offsets.push([length, at + text.indexOf(value), value.length]);
        parts.push(value);
        length += value.length;
    }
    function prose(text, at) {
        const until = at + text.length;
        for (const line of text.split('\n')) {
            if (code.test(line.replace(/\{\{(?:user|char)\}\}/gi, ''))) {
                at += line.length + 1;
                separator = true;
                continue;
            }
            let pos = 0;
            for (const token of line.matchAll(technical)) {
                append(line.slice(pos, token.index), at + pos);
                pos = token.index + token[0].length;
                separator = true;
            }
            append(line.slice(pos), at + pos);
            at += line.length + 1;
            if (at <= until) separator = true;
        }
    }
    while (cursor < raw.length) {
        const start = raw.indexOf('<', cursor);
        if (start !== cursor) {
            const end = start < 0 ? raw.length : start;
            prose(raw.slice(cursor, end), cursor);
            cursor = end;
            continue;
        }
        if (raw.startsWith('<!--', cursor)) {
            const end = raw.indexOf('-->', cursor + 4);
            if (end < 0) break;
            cursor = end + 3;
            continue;
        }
        tag.lastIndex = cursor;
        const token = tag.exec(raw);
        if (!token) {
            if (/^<\/?[a-z]/i.test(raw.slice(cursor, cursor + 3))) break;
            cursor++;
            continue;
        }
        cursor = tag.lastIndex;
        const name = token[1].toLowerCase(),
            closing = token[0][1] === '/';
        if (!inline.has(name)) separator = true;
        if (hidden.has(name) && !closing) {
            const end = new RegExp('</' + name + '\\s*>', 'ig');
            end.lastIndex = cursor;
            if (!end.exec(raw)) break;
            cursor = end.lastIndex;
        } else if (navigation.has(name)) control = Math.max(0, control + (closing ? -1 : 1));
    }
    const text = parts.join('');
    if (!length || label.test(text.trim())) return null;
    const { kind, id, path, version, disabled } = fragment;
    return {
        kind,
        id,
        path,
        version,
        disabled,
        text,
        replacement: { offsets, lines: lineStarts(raw) },
    };
}

function lineStarts(raw) {
    const starts = [0];
    for (let i = raw.indexOf('\n'); i !== -1; i = raw.indexOf('\n', i + 1)) starts.push(i + 1);
    return starts;
}
export function originalLine(fragment, start) {
    if (!fragment.replacement) return fragment.text.slice(0, start).split('\n').length;
    const range = originalRange(fragment, start, start + 1);
    return fragment.replacement.lines.findLastIndex((n) => n <= range.start) + 1;
}
export function originalRange(fragment, start, end) {
    if (!fragment.replacement) return { start, end };
    const { offsets } = fragment.replacement;
    const first = offsets.find(([i, , n]) => i + n > start);
    const last = offsets.findLast(([i]) => i < end);
    if (!first || !last) return { start, end };
    return {
        start: first[1] + Math.max(0, start - first[0]),
        end: last[1] + Math.min(last[2], end - last[0]),
    };
}
