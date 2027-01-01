import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workbench } from '../app/workbench.js';
import { editable, spliceText, standby } from '../domain/revision.js';
import { createProfile, activeRules } from '../domain/profiles.js';

const rules = activeRules(createProfile('test', 1));
async function fixture() {
    const card = {
        name: 'demo',
        description: '{{user}} 不要背叛。背叛。',
        alternate_greetings: ['不同开场'],
        extensions: {
            unknown: { custom: true },
            world: 'book',
            regex_scripts: [{ replaceString: '<script>' }],
            tavern_helper: { scripts: [{}] },
            RubyAnalyzer: {
                activePresetId: 'p',
                presets: [{ id: 'p', tasks: [{ enabled: true, promptKey: 'hint' }] }],
            },
        },
        character_book: {
            entries: [{ id: 3, keys: ['hint'], content: '背叛', enabled: false, extensions: { x: 1 } }],
        },
    };
    const book = { entries: { 7: { uid: 7, key: ['x'], content: '不要出轨', disable: false } } };
    const controller = new AbortController();
    const reader = { card: () => card, book: () => book };
    const session = await workbench(
        reader,
        { avatar: 'c', embedded: true, books: ['book'] },
        rules,
        controller.signal,
    );
    const ids = (type, kind) =>
        [...session.targets]
            .filter(([, t]) => t.type === type && (!kind || t.fragment.kind === kind))
            .map(([id]) => id);
    return { card, book, session, ids, controller };
}

test('isolation stops the writer and removes hidden instructions while preserving unknown data', async () => {
    const { card, session, book } = await fixture();
    const saved = JSON.stringify({ card, book });
    session.isolate();
    assert.equal(session.size, 4);
    const preview = await session.preview();
    assert.equal(preview.report.deep.ruby.tasks.length, 0);
    const { data } = JSON.parse((await preview.exportFile(0)).content);
    assert.deepEqual(data.extensions, { unknown: { custom: true }, RubyAnalyzer: standby() });
    assert.deepEqual(data.character_book.entries, [
        { id: 3, keys: [], content: '', enabled: false, extensions: { x: 1 } },
    ]);
    assert.deepEqual(data.alternate_greetings, card.alternate_greetings);
    assert.equal(data.description, card.description);
    assert.equal(JSON.stringify({ card, book }), saved);
    session.undo();
    assert.equal(session.size, 0);
    await assert.rejects(preview.exportFile(0), /草稿/);
});

test('paragraph edits preserve exact location, external copies and bindings are separate', async () => {
    const { session, ids, card, book } = await fixture();
    const hits = ids('text', 'card');
    session.set(hits[1], { value: '小雨' });
    session.set(ids('entry', 'external')[0], { mode: 'disable' });
    const p = await session.preview();
    assert.equal(p.names.length, 2);
    assert.ok(p.warnings.some((w) => w.includes('仍绑定')));
    const copy = JSON.parse((await p.exportFile(0)).content);
    assert.equal(copy.data.description, '{{user}} 不要背叛。小雨。');
    assert.equal(copy.description, undefined);
    assert.equal(card.description, '{{user}} 不要背叛。背叛。');
    const ext = JSON.parse((await p.exportFile(1)).content);
    assert.deepEqual(ext.entries[7], { ...book.entries[7], disable: true });
    assert.equal(book.entries[7].disable, false);
});

test('conflicting operations block preview and can be undone', async () => {
    const { session, ids } = await fixture();
    session.set(ids('text', 'external')[0], { value: '回家' });
    session.set(ids('entry', 'external')[0], { mode: 'disable' });
    await assert.rejects(session.preview(), /同一条目/);
    session.undo();
    const file = await (await session.preview()).exportFile(1);
    assert.equal(JSON.parse(file.content).entries[7].content, '不要回家');
});

test('stale sources, abort and invalid selections block export', async () => {
    for (const change of ['card', 'book', 'abort']) {
        const { session, card, book, controller } = await fixture();
        assert.throws(() => session.set(-1, {}));
        session.isolate();
        const result = await session.preview();
        if (change === 'card') card.extensions.unknown.custom = false;
        if (change === 'book') book.entries[7].uid = 5;
        if (change === 'abort') controller.abort();
        await assert.rejects(result.exportFile(0));
    }
});

test('edits cannot change macro boundaries, introduce commands, inject paths or overlap', () => {
    const edit = (value, start = 0, end = 1) => ({ value, start, end });
    for (const value of ['{{run::x}}', '<script>', 'https://x', '/ruby task', 'fetch(x)'])
        assert.throws(() => spliceText('abc', [edit(value)]));
    assert.throws(() => spliceText('{{user}}', [edit('x', 2, 4)]));
    assert.throws(() => spliceText('stat_data.score', [edit('x', 10, 12)]));
    assert.throws(() => spliceText('<script>abc</script>', [edit('x', 8, 9)]));
    assert.throws(() => spliceText('abc', [edit('x', 0, 2), edit('y', 1, 3)]));
    assert.throws(() => spliceText('🌳', [edit('x')]));
    assert.equal(spliceText('abXYcd', [edit('e', 4, 6), edit('f', 0, 2)]), 'fXYe');
    for (const path of [
        '/entries/__proto__/content',
        '/entries/constructor/content',
        '/data/extensions/RubyAnalyzer',
    ])
        assert.equal(editable({ path, kind: 'external' }), undefined);
});

test('new hits introduced by a revision are surfaced', async () => {
    const { session, ids } = await fixture();
    session.set(ids('text', 'card')[0], { value: '隐藏事件' });
    assert.ok((await session.preview()).warnings.some((s) => s.includes('新的规则')));
});
