// Fixed patterns only. A shared name is a possible dependency, not proof of execution.
const patterns = [
    [/\b_\.(set|add|insert|delete|remove|assign|get)\s*\(\s*['"]([^'"\n]{1,140})['"]/g, 1, 2],
    [/\{\{\s*(getvar|setvar|addvar|getglobalvar|setglobalvar|addglobalvar)::([^:}\n]{1,140})/gi, 1, 2],
    [/\b(getvar|setvar|getVar|setVar)\s*\(\s*['"]([^'"\n]{1,140})['"]/g, 1, 2],
    [/\b(stat_data)(?:\.([\w\u3400-\u9fff.]{1,140})|\[['"]([^'"\n]{1,140})['"]\])/g, 1, 2],
    [/"op"\s*:\s*"(replace|add|remove|insert|delta|test)"[^{}]{0,180}?"path"\s*:\s*"([^"\n]{1,140})"/g, 1, 2],
];
function normalized(value) {
    return value
        .trim()
        .replace(/^\//, '')
        .replaceAll('/', '.')
        .replace(/^stat_data\./, '');
}
export function analyzeVariables(texts) {
    const variables = new Map(),
        degraded = new Set(),
        notes = new Set();
    let count = 0;
    outer: for (const fragment of texts) {
        const text = fragment.text;
        if (/(?:_\.(?:set|add|get)|getvar|setvar)\s*\(\s*[^'"\s]/i.test(text))
            degraded.add('含动态变量名，静态分析无法还原');
        for (const [pattern, op, key] of patterns) {
            for (const m of text.matchAll(pattern)) {
                if (++count > 4000) {
                    degraded.add('变量引用较多，仅分析前 4000 处');
                    break outer;
                }
                const namespace = m[op].toLowerCase().includes('globalvar') ? 'global:' : 'local:';
                const name = normalized(m[key] ?? m[3]);
                if (!name) continue;
                const write = !/^(?:get.*|stat_data|test)$/i.test(m[op]);
                const nearby = text.slice(Math.max(0, m.index - 64), m.index + m[0].length + 64);
                const condition = !write && /(?:\bif\b|[<>]=?\s*-?\d|===?|条件|阈值)/i.test(nearby);
                if (!variables.has(namespace + name))
                    variables.set(namespace + name, { writes: [], reads: [] });
                const uses = variables.get(namespace + name);
                uses[write ? 'writes' : 'reads'].push({
                    fragment,
                    start: m.index,
                    end: m.index + m[0].length,
                    condition,
                });
            }
        }
    }
    if (variables.size) notes.add('变量取值和条件可达性未验证');
    return { links: [...variables.values()], degraded: [...degraded], notes: [...notes] };
}
