import { bookCopies } from '../domain/book-copies.js';
import { missingInput } from './inspection-input.js';
import { sourceIndex } from '../domain/source-index.js';
import { extract } from '../domain/sources.js';
import { detector } from '../domain/detect.js';
import { levels } from '../domain/profiles.js';
import { trace } from '../domain/chains.js';

const maxHints = 2000;

export async function scan(reader, selection, rules, signal, progress = () => {}) {
    if (!rules.length) throw Error('未选规则');
    const report = {
        inputErrors: [],
        degraded: [],
        notes: [],
        sources: [],
        hits: [],
        fragments: 0,
        entries: 0,
        gaps: [],
        texts: [],
    };
    const booksSeen = selection.indexed ? bookCopies() : null;
    const detect = detector(rules);
    let hintsFull = false;
    let visited = 0;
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
            booksSeen?.beginBook(),
        );
        if (!result.fragments.length) source.gaps.push('无可扫描文本');
        source.gaps.push(...new Set(result.gaps));
        report.degraded.push(...result.degraded);
        report.notes.push(...result.notes);
        report.entries += result.entries;
        for (const fragment of result.fragments) {
            if (visited++ % 40 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
            signal.throwIfAborted();
            source.count++;
            if (booksSeen?.duplicates.has(fragment)) continue;
            // The local hint budget never controls the source cursor.
            if (!hintsFull) {
                for (const hit of detect(fragment)) {
                    if (report.hits.length === maxHints) {
                        report.degraded.push('本地关键词线索只保留前 ' + maxHints + ' 处');
                        hintsFull = true;
                        break;
                    }
                    report.hits.push(hit);
                }
            }
            report.texts.push(fragment);
            report.fragments++;
        }
    }
    if (booksSeen?.count) {
        report.copies = booksSeen.copies;
        report.notes.push('已合并 ' + booksSeen.count + ' 条跨书副本，保留各来源位置。');
    }
    return finish(report, selection, card);
}

function finish(report, selection, card) {
    if (selection.deep === true || selection.indexed === true) {
        report.deep = trace(report, card?.extensions?.RubyAnalyzer, selection.mode);
        report.degraded.push(...report.deep.degraded);
        report.notes.push(...report.deep.notes);
        // Unresolved Ruby references still require review, but do not prevent submission.
        report.gaps.push(...report.deep.ruby.gaps);
        if (selection.indexed === true) report.index = sourceIndex(report);
    }
    const order = Object.keys(levels);
    report.hits.sort((a, b) => order.indexOf(a.rule.severity) - order.indexOf(b.rule.severity));
    for (const message of new Set(report.sources.flatMap((s) => s.gaps))) missingInput(report, message);
    // The legacy local workbench has a single list of warnings.
    if (!selection.indexed) report.gaps.push(...report.degraded, ...report.notes);
    return report;
}

// Fast snapshot label only. No write authorisation relies on this checksum.
function digest(data) {
    const json = JSON.stringify(data);
    let hash = 2166136261;
    for (let i = 0; i < json.length; i++) hash = Math.imul(hash ^ json.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(16).padStart(8, '0');
}
