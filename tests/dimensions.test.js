import test from 'node:test';
import assert from 'node:assert/strict';
import { alternatives, matchRange, readImpact } from '../domain/dimensions.js';
import { createProfile, validateProfile, activeRules } from '../domain/profiles.js';
import { pack, unpack, merge } from '../domain/transfer.js';
import { compose, snapshotProfile } from '../domain/compose.js';
import { loadLibrary } from '../domain/library.js';
import { setTag } from '../domain/tags.js';
import { applyPolicy } from '../domain/policy.js';
import { decisionMessages } from '../domain/decision.js';
import { validateRow } from '../domain/coverage.js';

function item(id, rows) {
    const profile = createProfile(id, 4);
    setTag(profile, 'T140', 'block');
    if (rows) profile.ranges = { T140: rows };
    return { id, profile, visible: true, description: '' };
}
const a = { target: ['玩家'], avoid: ['不可避开'] };
const b = { target: ['配角'], trigger: ['后台任务'] };
const state = (...items) => ({ items, selected: items.map((i) => i.id) });

test('same axis alternatives, conjunctions and correlated OR clauses', () => {
    const groups = alternatives([a, b, a]);
    assert.equal(groups.length, 2);
    assert.equal(
        matchRange(groups, readImpact({ target: '玩家', avoid: '可避开', trigger: '后台任务' })),
        'outside',
    );
    assert.equal(
        matchRange(groups, readImpact({ target: ['配角', '玩家'], trigger: ['后台任务', '玩家选择'] })),
        'match',
    );
    assert.equal(matchRange(groups, readImpact({ target: '玩家' })), 'unknown');
    assert.equal(matchRange([{ target: ['玩家', '主要角色'] }], readImpact({ target: '主要角色' })), 'match');
});
test('composition and snapshots retain alternatives; one unrestricted preset wins', () => {
    const s = state(item('one', [a]), item('two', [b]));
    const r = compose(s).rules[0];
    assert.deepEqual(r.ranges, alternatives([a, b]));
    assert.deepEqual(snapshotProfile(s, 'copy').ranges.T140, r.ranges);
    for (const pair of [
        [item('one', [a]), item('two')],
        [item('one'), item('two', [b])],
    ])
        assert.equal(compose(state(...pair)).rules[0].ranges, undefined);
});
test('settings roundtrip, dedup, unknown values and custom rule remapping', () => {
    const items = unpack(pack([item('first', [a]), item('second', [b]), item('third', [a])]));
    const merged = merge(loadLibrary(), items);
    assert.equal(merged.stats.added, 2);
    assert.equal(merged.stats.skipped, 1);
    for (const bad of [[{}], [{ target: ['不存在'] }], [{ trigger: '玩家选择' }], [{ bad: ['玩家'] }], []])
        assert.throws(() => validateProfile(item('bad', bad).profile));
    const p = item('invalid').profile;
    assert.throws(() => validateProfile({ ...p, ranges: { unknown: [a] } }));
    const custom = (name, row) => {
        const profile = createProfile(name, 4);
        profile.custom = [{ id: 'custom-one', label: name, category: '自定义', definition: name, hints: [] }];
        profile.preferences['custom-one'] = { enabled: true, severity: 'block' };
        profile.ranges = { 'custom-one': [row] };
        return { profile, id: name, description: '', visible: true };
    };
    const s = state(custom('aa', a), custom('bb', b));
    const copy = snapshotProfile(s, 'copy');
    assert.equal(Object.keys(copy.ranges).length, 2);
    assert.deepEqual(
        activeRules(copy).map((r) => r.ranges),
        [[a], [b]],
    );
});
test('out of range evidence remains traceable, uncertain and malformed impact cannot clear a finding', () => {
    const rule = activeRules(item('a', [a]).profile)[0];
    const run = (impact, state = 'confirmed') =>
        applyPolicy(
            {
                complete: true,
                limits: [],
                findings: [{ rule, state, impact, fragment: { text: '测试' }, support: [{}] }],
            },
            {},
        );
    const other = readImpact({ target: '配角', avoid: '不可避开' });
    assert.equal(run(other).exempt[0].exception, 'outside');
    assert.equal(run(other, 'pending').findings[0].state, 'pending');
    for (const impact of [
        undefined,
        readImpact({ target: ['玩家'], avoid: ['不可避开', '可避开'] }),
        readImpact({ target: '未知' }),
    ])
        assert.equal(run(impact).findings[0].state, 'pending');
    assert.equal(run(readImpact(a)).definite, 1);
});
test('range metadata only travels with configured tags; row receipt keeps impact', () => {
    const rules = activeRules(item('a', [a]).profile);
    for (const mode of ['avoid', 'oneshot']) {
        const msg = decisionMessages({ items: [], partial: false }, rules, mode);
        assert.deepEqual(JSON.parse(msg[1].content).rules[0].ranges, [a]);
        const clean = decisionMessages({ items: [], partial: false }, activeRules(item('b').profile), mode);
        assert.doesNotMatch(JSON.stringify(clean), /impact|ranges/);
    }
    const fragment = { path: '/data/description', text: '玩家死亡' };
    const unit = { id: 'F0', kind: 'field', data: { checks: [] }, sources: [{ fragment, meta: { ref: 0 } }] };
    const row = validateRow(
        unit,
        ['F0', 'read', 1, [['T140', 'forced', 1, 'other', '说明', a]]],
        rules,
        {
            spans: new Map([
                [1, { span: { fragment, start: 0, end: 4, ref: 0 }, source: { ref: 0, links: [] } }],
            ]),
        },
        true,
    );
    assert.deepEqual(row.hits[0].impact, readImpact(a));
});
test('route receipts normalize exact synonyms without interpreting prose or changing profile imports', () => {
    const check = (avoid) => matchRange([a], readImpact({ target: ['玩家'], avoid }));
    for (const label of ['可规避', '可避免', '可避开']) {
        assert.equal(check([label]), 'outside');
        assert.equal(check(' ' + label + ' '), 'outside');
    }
    for (const label of ['不可规避', '无法规避', '不可避免', '无法避免', '不可避开'])
        assert.equal(check([label]), 'match');
    for (const value of ['不一定可规避', '可规避但仍会发生', ['可规避', '不可避免'], null, ['不确定']])
        assert.equal(check(value), 'unknown');
    assert.throws(() => alternatives([{ avoid: ['可规避'] }]));
});

test('M01 optional player outcome is excluded only when the receipt establishes an escape', () => {
    const rule = activeRules(item('a', [a]).profile)[0];
    const evaluate = (avoid) => {
        const impact = readImpact({ avoid, trigger: ['玩家选择'], target: ['玩家'] });
        const hit = {
            rule,
            impact,
            state: 'optional',
            summary: '选择蓝钮可避开。',
            fragment: { text: '选择不同按钮' },
            support: [{}],
        };
        return applyPolicy({ complete: true, limits: [], findings: [hit] }, {});
    };
    assert.equal(evaluate(['可规避']).exempt[0].exception, 'outside');
    assert.equal(evaluate(['不确定']).findings[0].state, 'pending');
    assert.equal(evaluate(['不可避免']).findings.length, 1);
});
