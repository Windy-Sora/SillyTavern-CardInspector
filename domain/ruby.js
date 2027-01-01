const list = (value) => (Array.isArray(value) ? value : []);
const string = (value) => (typeof value === 'string' ? value.trim() : '');

// RUBY matches exact keys (including comma-separated alternatives), even on disabled entries.
function indexEntries(texts) {
    const index = new Map();
    for (const f of texts) {
        if (f.uid == null || !f.path.endsWith('/content')) continue;
        const raw = JSON.parse(f.keys);
        const keys = new Set();
        for (const item of Array.isArray(raw) ? raw : [raw]) {
            const value = string(item);
            for (const k of [value, ...value.split(',')]) if (k.trim()) keys.add(k.trim());
        }
        for (const key of keys) {
            if (!index.has(key)) index.set(key, []);
            index.get(key).push(f);
        }
    }
    return index;
}

export function analyzeRuby(config, texts) {
    const tasks = [],
        degraded = new Set(),
        gaps = new Set();
    const presets = list(config?.presets);
    if (config == null) return { tasks, gaps: [], degraded: [], presets: 0 };
    if (presets.length > 32) degraded.add('RUBY 预设过多，部分跳过');
    const index = indexEntries(texts);
    const active = presets.filter((p) => p?.id && p.id === config.activePresetId);
    if (active.length !== 1) gaps.add('RUBY 活动预设不明确');
    const jailbreak = list(config.jailbreak?.items).filter((i) => i?.enabled === true).length;
    function resolve(key) {
        const matched = index.get(string(key)) ?? [];
        if (!matched.length) gaps.add('RUBY 引用未在选定书中找到');
        if (matched.length > 1) gaps.add('多个条目同键，无法确认运行时取值');
        return matched.slice(0, 32);
    }
    for (const [pi, p] of presets.slice(0, 32).entries()) {
        if (!Array.isArray(p?.tasks)) {
            gaps.add('RUBY 任务结构未知');
            continue;
        }
        const refs = new Map();
        for (const ref of list(p.referencePool)) {
            if (!string(ref?.varName)) continue;
            if (refs.has(ref.varName)) gaps.add('RUBY 参考变量重名');
            refs.set(ref.varName, ref.entryKey);
        }
        const all = p.tasks.slice(0, 512);
        if (p.tasks.length > 512) degraded.add('RUBY 任务过多，部分跳过');
        if (p.startupTask?.enabled) all.push(p.startupTask);
        for (const [i, t] of all.entries()) {
            if (!t || typeof t !== 'object') {
                gaps.add('RUBY 任务结构未知');
                continue;
            }
            const startup = t === p.startupTask;
            const path =
                '/data/extensions/RubyAnalyzer/presets/' + pi + (startup ? '/startupTask' : '/tasks/' + i);
            const enabled = active.length === 1 && p === active[0] && t.enabled === true;
            const prompts = resolve(t.promptKey);
            if (list(t.useReferences).length > 128 || list(t.useOutputs).length > 128)
                degraded.add('RUBY 引用过多，部分跳过');
            const inputs = list(t.useReferences)
                .slice(0, 128)
                .flatMap((key) => resolve(refs.get(key)));
            const previous = [];
            for (const key of list(t.useOutputs).slice(0, 128)) {
                const source = all.findIndex((other) => string(key) && other?.outputVarName === key);
                if (source < 0) gaps.add('RUBY 历史输出来源未知');
                else previous.push(source);
            }
            const slots = list(t.cyclePositions).length
                ? t.cyclePositions
                : [t.cyclePosition ?? t.triggerFloor];
            tasks.push({
                path,
                index: i,
                preset: pi,
                enabled,
                startup,
                manual: !!t.manualOnly,
                director: !!p.director?.enabled,
                slots: slots.filter(Number.isSafeInteger).slice(0, 32),
                gated: !!t.keywordScanEnabled && list(t.keywordScanKeywords).some((k) => string(k)),
                override: !!t.enableJailbreak && jailbreak > 0,
                output: !!string(t.outputKey),
                outputConstant: !!t.outputConstant,
                outputDisabled: !!t.outputDisable,
                previous,
                prompts,
                inputs,
            });
        }
    }
    return { tasks, presets: presets.length, jailbreak, gaps: [...gaps], degraded: [...degraded] };
}
