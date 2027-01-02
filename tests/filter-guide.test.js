import { catalog } from '../domain/profiles.js';
import { ruleGuide } from '../ui/tag-guide.js';
import { riskLevel } from '../domain/rating.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { filterGuide, exceptionText } from '../ui/filter-guide.js';
import { guidePreference } from '../ui/guide-setting.js';
import { setLanguage } from '../ui/locale.js';
import { loadLibrary } from '../domain/library.js';
import { selectableAllowances } from '../domain/policy.js';
import { compose } from '../domain/compose.js';
import { setTag } from '../domain/tags.js';

setLanguage('zh');
test('guide preference defaults off, persists separately and tolerates blocked storage', () => {
    const map = new Map();
    const read = () =>
        guidePreference(() => ({ getItem: (k) => map.get(k), setItem: (k, v) => map.set(k, v) }));
    assert.equal(read().enabled(), false);
    read().set(true);
    assert.equal(read().enabled(), true);
    read().set(false);
    assert.equal(read().enabled(), false);
    const local = guidePreference(() => {
        throw new Error('blocked');
    });
    local.set(true);
    assert.equal(local.enabled(), true);
});
test('summary follows actual selection and never modifies profiles', () => {
    const s = loadLibrary();
    for (const selected of [[], s.selected, s.items.map((i) => i.id)]) {
        const source = { ...s, selected };
        const before = structuredClone(source);
        const view = filterGuide(source);
        assert.deepEqual(
            view.members.map((m) => m.ruleId),
            compose(source).rules.map((r) => r.id),
        );
        assert.deepEqual(source, before);
        if (!selected.length) assert.match(view.summary, /还没选/);
    }
});
test('overlaps retain stronger grade, deduplicate exceptions and merge scope', () => {
    const a = structuredClone(loadLibrary().items.find((i) => i.id === 'ntr'));
    const b = { ...structuredClone(a), id: 'custom-overlap' };
    setTag(a.profile, 'T037', 'warn');
    b.profile.strictness = 'strict';
    for (const i of [a, b]) i.profile.waivers = [{ rule: 'T037', text: '只是传闻', enabled: true }];
    a.profile.ranges = { T037: [{ target: ['玩家', '配角'], trigger: ['玩家选择'] }] };
    const one = filterGuide(null, a).members.find((m) => m.ruleId === 'T037');
    assert.equal(one.block, false);
    assert.match(one.details[0].lines[0], /玩家 或 配角.*同时满足/);
    const both = filterGuide({ items: [a, b], selected: [a.id, b.id] });
    const matches = both.members.filter((m) => m.ruleId === 'T037');
    assert.equal(matches.length, 1);
    assert.equal(matches[0].block, true);
    assert.deepEqual(matches[0].details, [{ title: '自定义豁免', lines: ['只是传闻'] }]);
    assert.match(both.notes[0].text, /较高等级/);
    assert.match(both.notes[1].title, /严格/);
});
test('main switches override presets without changing the individual explanation', () => {
    const item = loadLibrary().items.find((i) => i.id === 'past');
    for (const key of Object.keys(selectableAllowances)) {
        item.profile.allowances = { [key]: true };
        const single = filterGuide(null, item);
        assert.ok(single.notes.some((n) => n.text === exceptionText(key)));
        for (const id of ['third', 'breach']) assert.ok(single.members.some((m) => m.ruleId === id));
        const view = filterGuide({ items: [item], selected: [item.id], overrides: { [key]: false } });
        assert.ok(!view.notes.some((n) => n.text === exceptionText(key)));
        assert.match(view.notes.at(-1).text, /关闭/);
    }
});
test('built-in summary and exception explanations are bilingual', () => {
    setLanguage('en');
    try {
        const view = filterGuide(loadLibrary());
        const a = loadLibrary().items.find((i) => i.id === 'history');
        const b = { ...structuredClone(a), id: 'custom-history' };
        b.profile.history.count = 7;
        const scope = filterGuide({ items: [a, b], selected: [a.id, b.id] })
            .members.filter((m) => m.id === 'T065')
            .flatMap((m) => m.details[0].lines);
        assert.equal(scope.length, 2);
        assert.match(scope.join(' '), /7 distinct partners/);
        assert.doesNotMatch(scope.join(' '), /\p{Script=Han}/u);
        assert.doesNotMatch(view.summary, /\p{Script=Han}/u);
        for (const key of Object.keys(selectableAllowances))
            assert.doesNotMatch(exceptionText(key), /\p{Script=Han}/u);
    } finally {
        setLanguage('zh');
    }
});

test('legacy severities agree with the actual rating for a confirmed hit', () => {
    const item = loadLibrary().items.find((i) => i.id === 'partners');
    for (const severity of ['serious', 'block', 'warn', 'info']) {
        item.profile.preferences.multiple = { enabled: true, severity };
        const entry = filterGuide(null, item).members.find((m) => m.id === 'multiple');
        assert.equal(entry.block, riskLevel({ rule: { severity }, state: 'confirmed' }) === 2);
    }
});
test('English legacy explanations do not leak raw search hints or translate user text', () => {
    setLanguage('en');
    try {
        for (const rule of catalog) {
            const { meaning } = ruleGuide(rule);
            assert.ok(meaning);
            assert.doesNotMatch(meaning, /\p{Script=Han}/u, rule.id);
        }
        assert.equal(
            ruleGuide({ id: 'custom-one', label: '自定义', definition: '保留原文' }).meaning,
            '保留原文',
        );
    } finally {
        setLanguage('zh');
    }
});
