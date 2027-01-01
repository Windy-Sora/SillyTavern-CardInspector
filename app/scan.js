import { sourceIndex } from '../domain/source-index.js';
import { extract } from '../domain/sources.js';
import { detector } from '../domain/detect.js';
import { levels } from '../domain/profiles.js';
import { trace } from '../domain/chains.js';

export async function scan(reader, selection, rules, signal, progress = () => {}) {
    if (!rules.length) throw Error('未选规则');
    const report = { sources: [], hits: [], fragments: 0, entries: 0, gaps: [], texts: [] };
    const detect = detector(rules);
    const { avatar, embedded, books } = selection;
    const queue = [
        { kind: 'card', id: avatar },
        ...[...new Set(books)].map((id) => ({ kind: 'external', id })),
    ];
    let card;
    if (embedded) queue.splice(1, 0, { kind: 'embedded', id: avatar });
    for (const { kind, id } of queue) {
        signal.throwIfAborted();
        progress(report.sources.length, queue.length);
        const source = { kind, id, gaps: [], count: 0 };
        report.sources.push(source);
        let data;
        try {
            if (kind === 'card') data = card = await reader.card(id);
            else if (kind === 'embedded') data = card?.character_book;
            else data = await reader.book(id);
            if (!data) throw Error();
        } catch {
            signal.throwIfAborted();
            source.gaps.push('来源读取失败');
            continue;
        }
        signal.throwIfAborted();
        const version = digest(data);
        const result = extract(
            { kind, id, data, version },
            selection.deep === true || selection.indexed === true,
        );
        if (!result.fragments.length) source.gaps.push('无可扫描文本');
        source.gaps.push(...new Set(result.gaps));
        report.entries += result.entries;
        for (const fragment of result.fragments) {
            if (report.fragments % 40 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
            signal.throwIfAborted();
            for (const hit of detect(fragment)) {
                if (report.hits.length >= 2000) {
                    report.gaps.push('已到 2000 条线索上限，后续范围未完成');
                    return finish(report, selection, card);
                }
                report.hits.push(hit);
            }
            source.count++;
            report.texts.push(fragment);
            report.fragments++;
        }
    }
    return finish(report, selection, card);
}

function finish(report, selection, card) {
    if (selection.deep === true || selection.indexed === true) {
        report.deep = trace(report, card?.extensions?.RubyAnalyzer);
        report.gaps.push(...report.deep.gaps);
        if (selection.indexed === true) report.index = sourceIndex(report);
    }
    const order = Object.keys(levels);
    report.hits.sort((a, b) => order.indexOf(a.rule.severity) - order.indexOf(b.rule.severity));
    report.gaps.push(...report.sources.flatMap((s) => s.gaps));
    return report;
}

// Fast snapshot label only. No write authorisation relies on this checksum.
function digest(data) {
    const json = JSON.stringify(data);
    let hash = 2166136261;
    for (let i = 0; i < json.length; i++) hash = Math.imul(hash ^ json.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(16).padStart(8, '0');
}
