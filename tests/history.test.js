import { reviewQueue } from '../domain/focus.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    historyButtons,
    historySelection,
    addedHistoryPresets,
    historyGuidance,
    isHistoryRule,
} from '../domain/history.js';
import { loadLibrary, resetLayout, maxItems } from '../domain/library.js';
import { compose } from '../domain/compose.js';
import { pack, unpack } from '../domain/transfer.js';
import { searchTags } from '../domain/tags.js';
import { examples, exampleCard } from './history-samples.js';
import { scan } from '../app/scan.js';
import { analysisPlan } from '../app/pipeline.js';
test('history selection is additive, idempotent, limited to visible presets and reversible', () => {
    const state = loadLibrary();
    assert.deepEqual(state.selected, ['ntr', 'betrayal', 'hidden']);
    assert.equal(historyGuidance(compose(state).rules), '');
    const all = historySelection(state, true);
    assert.equal(all.selected.length, state.selected.length + 8);
    assert.deepEqual(historySelection(all, true), all);
    assert.deepEqual(historySelection(all, false), state);
    const chosen = compose(all).rules.filter(isHistoryRule);
    assert.equal(chosen.length, 10);
    assert.equal(new Set(chosen.map((x) => x.id)).size, 10);
    assert.match(historyGuidance(chosen), /逐人/);
    state.items.find((i) => i.id === 'past').visible = false;
    assert.ok(!historySelection(state, true).selected.includes('past'));
    assert.ok(searchTags('past crush').some((t) => t.id === 'T346'));
    assert.ok(searchTags('非初恋').some((t) => t.id === 'T346'));
});
test('migration keeps old selections, custom items and user-edited names at full capacity', () => {
    const old = loadLibrary();
    old.items = old.items.filter((i) => !addedHistoryPresets.some(([id]) => id === i.id));
    old.selected = ['past', 'history', 'ntr'];
    old.items.find((i) => i.id === 'past').profile.name = '自定名称';
    while (old.items.length < 106)
        old.items.push({ ...structuredClone(old.items[0]), id: 'user-' + old.items.length });
    const next = loadLibrary(old);
    assert.equal(next.items.length, maxItems);
    assert.deepEqual(next.items.slice(0, 106), old.items);
    assert.deepEqual(new Set(next.selected), new Set(old.selected));
    assert.deepEqual(loadLibrary(next), next);
    assert.deepEqual(unpack(pack(next.items)), next.items);
    assert.deepEqual(resetLayout(next).selected, ['ntr', 'betrayal', 'hidden']);
});
test('all 24 history cards reach all three analysis plans with ordinary, book and replacement evidence', async () => {
    const { rules } = compose(historySelection(loadLibrary(), true));
    for (const s of examples) {
        const card = exampleCard(s);
        const report = await scan(
            { card: () => card },
            { avatar: 'mock', indexed: true, mode: 'focused', books: [], embedded: !!card.character_book },
            rules,
            new AbortController().signal,
        );
        for (const mode of ['avoid', 'focused', 'oneshot']) {
            const plan = analysisPlan(report, mode);
            assert.ok(
                plan.units.some((u) => u.sources.some((x) => x.fragment.text.includes(s[4] ?? s[3] ?? s[1]))),
            );
        }
    }
    assert.equal(historyButtons.length, 8);
});

test('deep review only queues overlooked history evidence when history is enabled', async () => {
    const state = loadLibrary();
    const { rules } = compose(historySelection(state, true));
    const past = rules.find((rule) => rule.id === 'past');
    const report = await scan(
        { card: () => exampleCard(examples.find((x) => x[0] === 'regex')) },
        { avatar: 'test', books: [], indexed: true, mode: 'focused' },
        rules,
        new AbortController().signal,
    );
    const { units } = analysisPlan(report, 'focused');
    const done = new Map(units.map((u) => [u.id, { type: 'read', hits: [], dismissed: [] }]));
    const story = units.find((u) => u.sources[0].fragment.replacement);
    assert.deepEqual(reviewQueue(units, done, [], compose(state).rules), []);
    assert.deepEqual(reviewQueue(units, done, [], rules), [story]);
    assert.deepEqual(reviewQueue(units, done, [{ rule: past, ref: story.sources[0].meta.ref }], rules), []);
});
