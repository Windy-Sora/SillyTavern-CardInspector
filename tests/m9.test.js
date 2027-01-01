import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary, validateLibrary, place, resetLayout, original } from '../domain/library.js';
import { compose, snapshotProfile } from '../domain/compose.js';
import { readSettings, activeRules } from '../domain/profiles.js';
import { pack, unpack, merge } from '../domain/transfer.js';
import { applyPolicy } from '../domain/policy.js';
import { setTag } from '../domain/tags.js';

const ids = (rules) => rules.map((r) => r.id).sort();
test('the intimacy preset scopes partners consistently across old player history settings', () => {
    const lib = loadLibrary();
    const item = lib.items.find((i) => i.id === 'intimacy');
    item.profile.name = '有亲密经历';
    lib.selected = ['intimacy'];
    for (const playerHistory of [false, true]) {
        lib.overrides = { playerHistory };
        const saved = validateLibrary(lib);
        assert.equal(saved.items.find((i) => i.id === 'intimacy').profile.name, original('intimacy').profile.name);
        const rule = compose(saved).rules.find((r) => r.id === 'T063');
        assert.match(rule.definition, /玩家本人.*相对该角色为异性.*姐妹亲情.*同性.*pending/);
    }
});
function custom(id, text = '模拟风险') {
    const item = original('ntr');
    item.id = id;
    item.profile.name = id;
    const p = item.profile;
    p.custom.push({ id: 'custom-x', category: '自定义', label: text, definition: text, hints: [] });
    p.preferences['custom-x'] = { enabled: true, severity: 'block' };
    return item;
}
test('M9 preserves old custom profiles and migrates the active M8 shortcut without preference searches', () => {
    const raw = readSettings(null);
    raw.active = 2;
    const state = loadLibrary(raw);
    assert.equal(state.selected[0], 'legacy-2');
    assert.deepEqual(
        state.items.slice(-4).map((i) => i.profile),
        raw.profiles,
    );
    const legacy = loadLibrary({ ...raw, playstyle: 'harem' });
    assert.ok(compose(legacy).policy.harem);
    assert.ok(!compose(legacy).rules.some((r) => r.positive));
    assert.deepEqual(loadLibrary(JSON.parse(JSON.stringify(legacy))), legacy);
    assert.throws(() => loadLibrary({ ...state, version: 10 }));
});
test('M9 multi-select is order independent, retains strongest severity, and snapshots a standalone combination', () => {
    const state = loadLibrary();
    const a = custom('a'),
        b = custom('b'),
        c = custom('c', '不同内容');
    b.profile.tags.T037 = 'warn';
    b.profile.strictness = 'strict';
    const data = validateLibrary({
        ...state,
        items: [...state.items, a, b, c],
        selected: ['partners', 'intimacy', 'betrayal', 'a', 'b', 'c'],
        overrides: { harem: true, playerHistory: true },
    });
    const before = structuredClone(data);
    const result = compose(data);
    assert.equal(result.strictness, 'strict');
    assert.equal(result.rules.find((r) => r.id === 'T037').severity, 'block');
    assert.equal(result.rules.filter((r) => r.id.startsWith('custom-')).length, 2);
    assert.equal(new Set(ids(result.rules)).size, result.rules.length);
    assert.match(result.rules.find((r) => r.id === 'T063').definition, /玩家本人/);
    assert.deepEqual(compose({ ...data, items: data.items.slice().reverse() }), result);
    assert.deepEqual(ids(activeRules(snapshotProfile(data, '独立组合'))), ids(result.rules));
    assert.deepEqual(data, before);
    assert.equal(compose({ ...data, selected: [] }).rules.length, 0);
});
test('M9 selection follows visibility and resets without deleting custom work', () => {
    const state = place(loadLibrary(), custom('mine'));
    state.selected.push('mine');
    assert.ok(!place(state, { ...state.items.at(-1), visible: false }).selected.includes('mine'));
    const reset = resetLayout(state);
    assert.deepEqual(reset.selected, loadLibrary().selected);
    assert.ok(!reset.items.at(-1).visible);
    assert.deepEqual(reset.items.at(-1).profile, state.items.at(-1).profile);
});
function hit(id, text, scope) {
    const fragment = { text };
    return {
        rule: { id, severity: 'block' },
        state: 'confirmed',
        scope,
        fragment,
        start: 0,
        end: text.length,
        support: [{ fragment, start: 0, end: text.length }],
    };
}
test('M9 exempts consensual structures only, never third parties or betrayal in the same context', () => {
    const state = loadLibrary();
    const item = original('partners');
    for (const id of ['T024', 'T034', 'T015']) setTag(item.profile, id, 'block');
    item.profile.allowances.harem = true;
    const data = place(
        { ...state, selected: ['partners', 'ntr', 'betrayal'], overrides: { allFemale: true } },
        item,
    );
    const { policy, rules } = compose(data);
    const text = '她们都是玩家的恋人，全员同意。';
    const group = '玩家的后宫，全员同意。';
    const findings = [
        ...['multiple', 'T024', 'T034', 'third', 'breach', 'T037'].map((id) =>
            hit(id, group, 'player_group'),
        ),
        hit('femaleWorld', '全女世界背景', 'all_female'),
        hit('multiple', text + '有人不知情，瞒着对方。', 'player_group'),
        hit('multiple', group, 'other'),
    ];
    assert.ok(findings.every((h) => ids(rules).includes(h.rule.id)));
    const out = applyPolicy({ findings, complete: true, limits: [] }, policy);
    assert.deepEqual(ids(out.exempt.map((h) => h.rule)), ['T024', 'T034', 'femaleWorld', 'multiple']);
    assert.deepEqual(ids(out.findings.map((h) => h.rule)), [
        'T037',
        'breach',
        'multiple',
        'multiple',
        'third',
    ]);
    assert.equal(compose({ ...data, overrides: { harem: false } }).policy.harem, false);
});
test('M9 batch import, same file, renamed equivalent rules and legacy JSON', () => {
    const base = loadLibrary();
    const items = [custom('one'), custom('two', '不同内容')];
    const file = pack(items);
    const first = merge(base, unpack(file));
    assert.equal(first.stats.added, 2);
    assert.equal(merge(first.state, unpack(file)).stats.skipped, 2);
    assert.equal(merge(first.state, unpack(JSON.stringify(items[0].profile))).stats.skipped, 1);
    assert.equal(merge(first.state, [custom('renamed')]).stats.skipped, 1);
    assert.equal(merge(base, unpack(pack([items[0], items[0]]))).stats.added, 1);
    assert.equal(merge(base, unpack(pack(base.items))).stats.skipped, base.items.length);
});
test('M9 import conflict requires explicit overwrite or copy, bad batch is atomic', () => {
    const state = place(loadLibrary(), custom('one'));
    const changed = custom('one', '新规则');
    assert.equal(merge(state, [changed]).stats.skipped, 1);
    const copy = merge(state, [changed], () => 'copy');
    assert.notEqual(copy.state.items.at(-1).id, 'one');
    assert.equal(merge(state, [changed], () => 'replace').stats.updated, 1);
    const bad = JSON.parse(pack([changed, custom('two')]));
    bad.items[1].profile.tags.T999 = 'block';
    assert.throws(() => unpack(JSON.stringify(bad)));
    assert.throws(() => unpack('{'));
    assert.throws(() => unpack(JSON.stringify({ ...bad, version: 99 })));
    assert.equal(state.items.at(-1).profile.custom[0].definition, '模拟风险');
    assert.ok(!pack([{ ...changed, apiKey: 'secret' }]).includes('secret'));
});
