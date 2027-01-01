// Inspect scalar text only. Never compile card regexes, interpret templates or fetch resources.
const formats = new Map([
    ['RubyAnalyzer', 'ruby'],
    ['regex_scripts', 'regex'],
    ['tavern_helper', 'helper'],
    ['TavernHelper', 'helper'],
    ['mvu', 'mvu'],
    ['MVU', 'mvu'],
    ['variables', 'mvu'],
    ['scripts', 'helper'],
    ['stat_data', 'mvu'],
]);
export const supportsExtension = (key) => formats.has(key);
const skip = /^(?:id|api_?key|secret|authorization|password|token|accessToken|proxy_password)$/i;

export function inspectExtensions(snapshot) {
    const { kind, id, data, version } = snapshot;
    const fragments = [],
        gaps = new Set();
    let nodes = 0,
        chars = 0;
    function walk(value, path, format, disabled, depth) {
        if (++nodes > 30000 || chars > 4000000 || depth > 20) {
            gaps.add('扩展结构过大，未完全提取');
            return;
        }
        if (typeof value === 'string' && value.trim()) {
            chars += value.length;
            if (chars > 4000000) {
                gaps.add('扩展结构过大，未完全提取');
                return;
            }
            fragments.push({ kind, id, version, path, text: value, format, disabled });
        } else if (value && typeof value === 'object') {
            const off = disabled || value.disabled === true || value.enabled === false;
            for (const [key, v] of Object.entries(value)) {
                if (nodes > 30000 || chars > 4000000) break;
                if (!skip.test(key))
                    walk(
                        v,
                        path + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1'),
                        format,
                        off,
                        depth + 1,
                    );
            }
        }
    }
    for (const [key, value] of Object.entries(data.extensions ?? {})) {
        if (formats.has(key)) walk(value, '/data/extensions/' + key, formats.get(key), false, 0);
    }
    return { fragments, gaps: [...gaps] };
}

const features = [
    ['script', /<script\b|\beval\s*\(|\bnew Function\s*\(|javascript:/i],
    ['external', /https?:\/\//i],
    ['network', /\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(/],
    ['command', /triggerSlash|executeSlashCommands|\/ruby\s+(?:key|task|write|rpc)\b/i],
    ['write', /\/ruby\s+write\b|setWorldbook|updateWorldbook|insertOrAssignVariables|setVariables\s*\(/i],
    ['render', /innerHTML\s*=|document\.write\s*\(/i],
];

export function scriptSignals(texts) {
    const found = [];
    for (const fragment of texts) {
        const flags = [];
        for (const [code, re] of features) {
            const match = re.exec(fragment.text);
            if (match) flags.push({ code, start: match.index, end: match.index + match[0].length });
        }
        if (flags.length) found.push({ fragment, flags });
    }
    return found;
}
