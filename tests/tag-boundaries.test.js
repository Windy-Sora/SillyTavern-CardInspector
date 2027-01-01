import test from 'node:test';
import assert from 'node:assert/strict';
import { tags, setTag, searchTags } from '../domain/tags.js';
import { activeRules, createProfile } from '../domain/profiles.js';
import { pack, unpack, merge } from '../domain/transfer.js';
import { loadLibrary } from '../domain/library.js';
import { compose } from '../domain/compose.js';
import { decisionMessages } from '../domain/decision.js';
import { auditMessages } from '../domain/audit.js';
import { focusedMessages } from '../domain/focus.js';

const additions = tags.filter((t) => Number(t.id.slice(1)) >= 241 && t.id <= 'T296');
function packets(rules) {
    const packet = { items: [], partial: true };
    return [
        decisionMessages(packet, rules, 'avoid'),
        decisionMessages(packet, rules, 'oneshot'),
        auditMessages({ materials: [], spans: new Map() }, [], rules),
        focusedMessages([], [], rules, null, true),
    ].map((messages) => JSON.parse(messages[1].content).rules);
}

test('new tags are opt-in, have unique names, and round-trip as a single deduplicated preset', () => {
    assert.deepEqual(
        additions.map((t) => t.id),
        Array.from({ length: 56 }, (_, n) => 'T' + (241 + n)),
    );
    const lib = loadLibrary();
    const defaults = compose(lib).rules;
    assert.ok(!defaults.some((r) => additions.some((t) => t.id === r.id)));
    const profile = createProfile('新标签', 4);
    for (const t of additions) {
        assert.ok(t.meaning && t.boundary && t.aliases && t.refs);
        assert.equal(tags.filter((x) => x.name === t.name).length, 1);
        assert.ok(searchTags(t.refs.split(' ')[0].slice(1)).includes(t));
        setTag(profile, t.id, 'block');
    }
    const items = unpack(pack([{ id: 'extra', description: '', profile, visible: true }]));
    assert.deepEqual(items[0].profile.tags, profile.tags);
    const first = merge(lib, items);
    assert.equal(merge(first.state, items).stats.skipped, 1);
    assert.deepEqual(compose(lib).rules, defaults);
    for (const sent of packets(activeRules(items[0].profile))) {
        assert.equal(sent.length, additions.length);
        for (const tag of additions) {
            const rule = sent.find((r) => r.id === tag.id);
            assert.ok(rule.definition.includes(tag.meaning) && rule.definition.includes(tag.boundary));
        }
        assert.doesNotMatch(JSON.stringify(sent), /g3038|g1447|~g|aliases|T037/);
    }
});
test('old aliases distinguish private dating, unrequited love and multiple leads', () => {
    for (const [alias, expected, unrelated] of [
        ['地下恋情', 'T246', 'T046'],
        ['单箭头', 'T247', 'T085'],
        ['多主角', 'T271', 'T018'],
    ]) {
        const ids = searchTags(alias).map((t) => t.id);
        assert.ok(ids.includes(expected) && !ids.includes(unrelated));
    }
});
test('relationship safeguards, choices and endings retain their distinct evidence boundaries in all passes', () => {
    const p = createProfile('边界', 4);
    p.allowances.harem = true;
    const boundaries = {
        secrecy: /对自己的伴侣.*向外界保密不算/,
        third: /单身竞争/,
        T246: /对外隐瞒.*背叛/,
        T248: /主动争取.*无需正面对峙.*单身.*不自动算插足/,
        T045: /感情摇摆.*互斥开场/,
        T250: /不等同同时交往/,
        T253: /只有|只能选指定答案/,
        T254: /都能选.*实质结果相同/,
        T143: /和平分开.*不算.*一条坏线/,
        T263: /彼此祝福.*分离本身不证明悲剧/,
        T261: /完整结局表/,
        T262: /唯一真结局/,
        T212: /切换身份/,
        T210: /老邻居.*室友.*自由填写/,
        T214: /好感数值.*独立构成门槛/,
        T251: /持续恶化.*突发外力/,
        T280: /防范危险.*限制自由/,
        T282: /反复主动.*出轨/,
        T289: /未婚.*普通室友/,
        T290: /室友身份.*伴侣/,
        T293: /不愿结婚.*自愿联姻/,
        T269: /玩家仍有决定权/,
    };
    for (const id of ['T046', ...Object.keys(boundaries).filter((id) => id.startsWith('T'))])
        setTag(p, id, 'warn');
    for (const sent of packets(activeRules(p))) {
        for (const [id, pattern] of Object.entries(boundaries))
            assert.match(sent.find((r) => r.id === id)?.definition, pattern, id);
        assert.ok(sent.some((r) => r.id === 'breach'));
        assert.ok(!sent.some((r) => r.id === 'T258'));
    }
});
