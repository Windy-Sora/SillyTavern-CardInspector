import test from 'node:test';
import assert from 'node:assert/strict';
import { tags, searchTags } from '../domain/tags.js';
import { loadLibrary, resetLayout } from '../domain/library.js';
import { compose } from '../domain/compose.js';
import { matchRange, readImpact, rangeGuidance } from '../domain/dimensions.js';
import { pack, unpack, merge } from '../domain/transfer.js';

const ids = ['age-risk', 'consent-risk', 'gore-risk', 'grotesque-risk', 'discomfort-risk', 'crime-risk'];

test('content tags are distinct, searchable, and retain existing boundaries', () => {
    const entries = tags.filter((t) => t.id >= 'T297' && t.id <= 'T345');
    assert.equal(entries.length, 49);
    for (const t of entries) {
        assert.ok(t.clarify && t.boundary && t.meaning && t.aliases);
        assert.equal(tags.filter((x) => x.name === t.name).length, 1);
        assert.ok(searchTags(t.name).includes(t));
    }
    for (const [term, id] of [
        ['近亲关系', 'T103'],
        ['绝望压抑', 'T239'],
        ['排泄物', 'T320'],
        ['犯罪', 'T330'],
    ])
        assert.ok(searchTags(term).some((t) => t.id === id));
});

test('legacy library migration is additive, idempotent, and preserves custom items at capacity', () => {
    const old = loadLibrary();
    old.items = old.items.filter((x) => !ids.includes(x.id));
    old.items[0].profile.name = '改名';
    old.items[1].visible = false;
    old.selected = ['ntr'];
    old.overrides = { harem: true };
    while (old.items.length < 100)
        old.items.push({ ...structuredClone(old.items[0]), id: 'user-' + old.items.length });
    const state = loadLibrary(old);
    assert.deepEqual(state.items.slice(0, 100), old.items);
    assert.deepEqual(state.selected, old.selected);
    assert.deepEqual(state.overrides, old.overrides);
    assert.deepEqual(
        state.items.slice(100).map((x) => x.id),
        ids,
    );
    assert.equal(unpack(pack(state.items)).length, 106);
    state.items.at(-1).visible = false;
    assert.deepEqual(loadLibrary(state), state);
    assert.deepEqual(resetLayout(state).selected, ['ntr', 'betrayal', 'hidden']);
});

test('combined content presets deduplicate; depiction survives export and reimport', () => {
    const state = loadLibrary();
    const rules = compose({ ...state, selected: ids }).rules;
    for (const id of ['T166', 'T299', 'T310', 'T317', 'T324', 'T345'])
        assert.equal(rules.filter((x) => x.id === id).length, 1);
    const preset = state.items.find((i) => i.id === 'crime-risk');
    preset.profile.ranges = { T330: [{ depiction: ['直接描写', '后台生成'] }] };
    const incoming = unpack(pack([preset]));
    assert.deepEqual(incoming[0].profile.ranges, preset.profile.ranges);
    assert.equal(merge(state, incoming).stats.skipped, 1);
});
test('depiction is optional, checks a single event, preserves uncertainty and accepts independent modifiers', () => {
    const rows = [{ depiction: ['直接描写'], target: ['玩家'] }];
    const check = (depiction, target = '玩家') => matchRange(rows, readImpact({ depiction, target }));
    assert.equal(check(['核心玩法', '直接描写']), 'match');
    assert.equal(check(['背景提及']), 'outside');
    assert.equal(check(['直接描写'], '配角'), 'outside');
    for (const value of [undefined, '后台生成', '未知', ['剧情涉及', '直接描写']])
        assert.equal(check(value), 'unknown');
    assert.equal(matchRange([{ depiction: ['后台生成'] }], readImpact({ depiction: '后台生成' })), 'match');
    assert.doesNotMatch(rangeGuidance([{ ranges: [{ target: ['玩家'] }] }]), /depiction/);
    assert.match(rangeGuidance([{ ranges: rows }]), /depiction/);
});
