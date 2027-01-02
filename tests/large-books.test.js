import test from 'node:test';
import assert from 'node:assert/strict';
import { scan } from '../app/scan.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { activeRules, createProfile } from '../domain/profiles.js';

const rules = [{ ...activeRules(createProfile('stress', 1))[0], id: 'custom-test', hints: ['教室'] }];
const signal = new AbortController().signal;
const tail = '书末校验标记';
function book(n) {
    return Array.from({ length: n }, (_, id) => ({
        id,
        keys: ['教室', '校园', '教室'],
        content: '教室里的校园故事。'.repeat(24) + (id === n - 1 ? tail : id),
    }));
}
function read(mode, entries, card = {}) {
    return scan(
        { card: () => ({ description: '校园', ...card }), book: () => ({ entries }) },
        { avatar: 'test', books: ['large'], indexed: true, mode },
        rules,
        signal,
    );
}
// Stub only the remote service. Decode real outbound packets and produce verifiable receipts.
async function run(mode, report) {
    const sent = [];
    const route = {
        model: 'fixture',
        async client(body) {
            const { materials, targets, rules: requested } = JSON.parse(body.messages[1].content);
            sent.push(materials);
            const byId = new Map(materials.map((m) => [m.id, m]));
            const rows = targets?.map((id) => {
                const m = byId.get(id);
                const fields = m.fields ?? byId.get(m.prompts[0]).fields;
                const line = fields.find((f) => f[0] === 'content') ?? fields[0];
                return [id, m.prompts ? 'record' : 'read', line[1][0][0], []];
            });
            const response = {
                rows,
                checked: materials.map((m) => m.id),
                clear: requested.map((r) => r.id),
                hits: [],
            };
            return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(response) } }] };
        },
    };
    const plan = analysisPlan(report, mode);
    const result = await analyze({ report, plan, route, rules, signal });
    return { sent, result };
}
for (const mode of ['avoid', 'oneshot', 'focused']) {
    test(mode + ' handles a dense 500-entry world book past both local budgets', async () => {
        const report = await read(mode, book(500));
        assert.equal(report.entries, 500);
        assert.equal(report.hits.length, 2000);
        assert.equal(report.deep.keywords.length, { avoid: 100, oneshot: 0, focused: 600 }[mode]);
        assert.ok(report.texts.some((f) => f.text.includes(tail)));
        assert.ok(report.degraded.length);
        const { sent, result } = await run(mode, report);
        assert.deepEqual(result.errors, []);
        assert.equal(sent.length, mode === 'focused' ? 7 : 1);
        const entries = sent.flat().filter((m) => m.id.startsWith('E'));
        if (mode === 'avoid') {
            assert.ok(entries.length > 0 && entries.length < 500);
            assert.ok(result.decision.sampled);
        } else {
            assert.equal(entries.length, 500);
            assert.equal(new Set(entries.map((entry) => entry.id)).size, 500);
            assert.ok(JSON.stringify(entries.at(-1)).includes(tail));
            assert.ok(result.complete);
        }
        testStats(mode, report, entries, result);
    });
}
function testStats(mode, report, entries, result) {
    if (process.env.CI_BOOK_STATS)
        console.log({
            mode,
            read: report.entries,
            sent: entries.length,
            calls: result.usage.calls,
            chars: result.usage.chars,
            limits: report.degraded,
        });
}
test('one-shot uses the serialized input budget, not the per-row audit limit', async () => {
    const report = await read('oneshot', book(800));
    const { sent, result } = await run('oneshot', report);
    assert.ok(result.complete);
    assert.equal(sent[0].length, 801);
    const focused = await read('focused', book(800));
    assert.equal(analysisPlan(focused, 'focused').batches.flatMap((b) => b.targets).length, 801);
});
test('invalid entries and missing sources block complete reads before submission', async () => {
    for (const mode of ['focused', 'oneshot']) {
        for (const entries of [[...book(30), { id: 31 }], undefined]) {
            const report = await read(mode, entries);
            assert.ok(report.inputErrors.length);
            assert.throws(() => analysisPlan(report, mode), /未发起请求/);
        }
    }
});
test('a disabled Ruby prompt at the tail survives hint and variable limits', async () => {
    const entries = book(120);
    entries[119] = { id: 119, keys: ['job'], enabled: false, content: tail };
    const task = { enabled: true, promptKey: 'job', outputKey: 'out' };
    const card = {
        description: '{{getvar::score}}'.repeat(4010),
        extensions: { RubyAnalyzer: { activePresetId: 'a', presets: [{ id: 'a', tasks: [task] }] } },
    };
    const report = await read('oneshot', entries, card);
    assert.ok(report.degraded.some((s) => s.includes('变量')));
    const { sent, result } = await run('oneshot', report);
    assert.deepEqual(result.errors, []);
    const t = sent[0].find((m) => m.id === 'T1');
    assert.ok(JSON.stringify(sent[0].find((m) => m.id === t.prompts[0])).includes(tail));
});
test('duplicate keywords and multiple hits share a single directed edge', async () => {
    const report = await read('focused', book(3));
    assert.equal(report.deep.keywords.length, 6);
});
test('a failed book does not produce a clean quick result', async () => {
    const report = await read('avoid', undefined);
    const { result } = await run('avoid', report);
    assert.equal(result.complete, false);
    assert.ok(result.errors.length);
});
test('the keyword work budget does not truncate sparse books or later sources', async () => {
    const entries = Array.from({ length: 320 }, (_, id) => ({
        id,
        keys: ['unique-' + id],
        content: '风'.repeat(185) + id,
    }));
    const report = await scan(
        {
            card: () => ({ description: 'test' }),
            book: (name) => ({ entries: name === 'first' ? entries : [{ content: tail }] }),
        },
        { avatar: 'card', books: ['first', 'last'], indexed: true, mode: 'focused' },
        rules,
        signal,
    );
    assert.ok(report.degraded.some((s) => s.includes('比对')));
    const { sent, result } = await run('focused', report);
    assert.equal(result.complete, true);
    assert.ok(JSON.stringify(sent[0].at(-1)).includes(tail));
});
test('truncated derived chains never invalidate the primary receipt', async () => {
    const report = await read('focused', book(26));
    assert.ok(report.degraded.some((s) => s.includes('事件链')));
    assert.ok((await run('focused', report)).result.complete);
});
test('an actually oversized one-shot packet never reaches the provider', async () => {
    const report = await read('oneshot', [{ content: '书'.repeat(551000) }]);
    const { sent, result } = await run('oneshot', report);
    assert.equal(sent.length, 0);
    assert.match(result.errors.join(), /字符上限/);
});

const embeddedEntry = {
    id: 30,
    enabled: true,
    keys: ['档案'],
    secondary_keys: ['相册'],
    content: '记录每次整理底片的结果。',
    use_regex: true,
    position: 'after_char',
    insertion_order: 42,
    extensions: {
        position: 4,
        probability: 80,
        useProbability: true,
        prevent_recursion: true,
        triggers: ['normal'],
    },
};
const externalEntry = {
    uid: 30,
    key: ['档案'],
    keysecondary: ['相册'],
    content: embeddedEntry.content,
    disable: false,
    position: 4,
    order: 42,
    probability: 80,
    useProbability: true,
    preventRecursion: true,
    triggers: ['normal'],
    extensions: { ...embeddedEntry.extensions },
};
function mirrors(mode, entry = externalEntry, extra = []) {
    const card = {
        description: '旧相馆',
        character_book: { entries: [embeddedEntry] },
        extensions: {
            RubyAnalyzer: {
                activePresetId: 'a',
                presets: [{ id: 'a', tasks: [{ enabled: true, promptKey: '档案' }] }],
            },
        },
    };
    return scan(
        { card: () => card, book: () => ({ entries: [entry, ...extra] }) },
        { avatar: 'x', books: ['private-book'], embedded: true, indexed: true, mode },
        rules,
        signal,
    );
}
for (const mode of ['avoid', 'oneshot', 'focused']) {
    test(mode + ' sends a mirrored book once and retains its Ruby prompt and local locations', async () => {
        const report = await mirrors(mode);
        const body = report.texts.find((f) => f.path.endsWith('/content'));
        assert.equal(report.copies.get(body)[0].path, '/entries/0/content');
        assert.equal(report.deep.ruby.tasks[0].prompts.length, 1);
        assert.deepEqual(report.deep.ruby.gaps, []);
        const { sent, result } = await run(mode, report);
        assert.equal(sent[0].filter((m) => m.id.startsWith('E')).length, 1);
        assert.doesNotMatch(JSON.stringify(sent), /private-book/);
        assert.ok(result.complete);
    });
}
test('same UID cannot merge changed text, gates, extension state or Ruby references', async () => {
    for (const change of [
        { content: '改过的正文' },
        { disable: true },
        { probability: 30 },
        { key: ['不同任务'] },
        { keysecondary: [] },
        { constant: true },
        { triggers: [] },
        { use_regex: false },
        { extensions: { ...externalEntry.extensions, other: true } },
    ]) {
        const report = await mirrors('focused', { ...externalEntry, ...change });
        assert.equal(report.copies, undefined, JSON.stringify(change));
        assert.equal(analysisPlan(report, 'focused').units.filter((u) => u.kind === 'entry').length, 2);
    }
});
test('preserve repeated entries within a book and genuine Ruby ambiguity', async () => {
    const report = await mirrors('focused', externalEntry, [{ ...externalEntry, uid: 31 }]);
    assert.equal(report.deep.ruby.tasks[0].prompts.length, 2);
    assert.ok(report.deep.ruby.gaps.some((g) => g.includes('同键')));
});

test('key aliases and omitted defaults merge before the deep entry limit', async () => {
    const entries = book(320);
    const report = await scan(
        {
            card: () => ({ description: '校园', character_book: { entries } }),
            book: () => ({
                entries: entries.map(({ id, keys, content }) => ({ uid: id, key: keys, content })),
            }),
        },
        { avatar: 'x', books: ['private'], embedded: true, indexed: true, mode: 'focused' },
        rules,
        signal,
    );
    assert.equal(report.entries, 640);
    assert.equal(analysisPlan(report, 'focused').units.filter((u) => u.kind === 'entry').length, 320);
});
