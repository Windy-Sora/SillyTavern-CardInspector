import { analyzeRuby } from './ruby.js';
import { analyzeVariables } from './variables.js';
import { scriptSignals } from './extensions.js';

import { keywordLinks } from './keyword-links.js';

// Join two different references at the very same field. Bound fan-out before walking cycles.
function paths(keywords, variables, byFragment, gaps) {
    const incoming = new Map(),
        chains = [];
    let count = 0;
    function add(source, target, type) {
        if (source === target || !source.uid || !target.uid) return;
        if (++count > 2000) {
            gaps.add('事件链分支过多，已截断');
            return;
        }
        if (!incoming.has(target)) incoming.set(target, new Map());
        incoming.get(target).set(source, type);
    }
    for (const { source, target } of keywords) add(source, target, '关键词');
    for (const v of variables) {
        const writers = new Set(v.writes.map((w) => w.fragment));
        const readers = new Set(v.reads.map((r) => r.fragment));
        for (const w of writers)
            for (const r of readers) {
                if (count > 2000) break;
                add(w, r, '变量');
            }
    }
    for (const [target, edges] of incoming) {
        if (!byFragment.has(target)) continue;
        for (const [middle, last] of edges)
            for (const [source, first] of incoming.get(middle) ?? []) {
                if (source === target) continue;
                if (chains.length >= 250) {
                    gaps.add('事件链展示达到上限');
                    return chains;
                }
                chains.push({ source, middle, target, first, last, rules: [...byFragment.get(target)] });
            }
    }
    return chains;
}

// A nearby negation is a review cue, never a semantic verdict.
function contextMarkers({ fragment, start, end }) {
    const before = fragment.text
        .slice(Math.max(0, start - 30), start)
        .split(/[。！？\n]/)
        .pop();
    const after = fragment.text.slice(end, end + 12).split(/[。！？\n]/)[0];
    const hints = [];
    if (/禁止|不许|不要|绝不|不得|不会|不能|没有|防止|不可|不允许|拒绝/.test(before))
        hints.push('附近含否定或限制');
    if (/若|如果|一旦|假如|可能|是否|判定|条件|触发/.test(before + after)) hints.push('附近含条件或判定');
    return hints;
}

export function trace(report, config, mode) {
    const ruby = analyzeRuby(config, report.texts);
    const variables = analyzeVariables(report.texts);
    const scripts = scriptSignals(report.texts);
    const degraded = new Set([...ruby.degraded, ...variables.degraded]);
    const notes = new Set(variables.notes);
    if (scripts.length) notes.add('脚本及外部资源仅做静态检查');
    if (ruby.presets) notes.add('RUBY 仅核对配置，未读取聊天书或运行时输出');
    const byFragment = new Map();
    for (const hit of report.hits) {
        hit.markers = contextMarkers(hit);
        if (!byFragment.has(hit.fragment)) byFragment.set(hit.fragment, new Set());
        byFragment.get(hit.fragment).add(hit.rule);
    }
    const rulesFor = (fragments) => [...new Set(fragments.flatMap((f) => [...(byFragment.get(f) ?? [])]))];
    for (const t of ruby.tasks) {
        t.rules = rulesFor([...t.inputs, ...t.prompts]);
        t.direct = rulesFor(t.prompts);
        t.priority = t.enabled && t.direct.some((r) => r.severity === 'block');
    }
    for (const v of variables.links) v.rules = rulesFor([...v.reads, ...v.writes].map((x) => x.fragment));
    const priority = new Set(byFragment.keys());
    for (const task of ruby.tasks) if (task.enabled) for (const prompt of task.prompts) priority.add(prompt);
    const keywords = keywordLinks(report.texts, { mode, priority, degraded, notes });
    const chains =
        mode === 'avoid' || mode === 'oneshot' ? [] : paths(keywords, variables.links, byFragment, degraded);
    const gaps = [...ruby.gaps, ...degraded, ...notes];
    return {
        ruby,
        variables: variables.links,
        scripts,
        keywords,
        chains,
        gaps,
        degraded: [...degraded],
        notes: [...notes],
    };
}
