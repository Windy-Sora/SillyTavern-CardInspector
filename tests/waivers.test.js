import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary, place, original } from '../domain/library.js';
import { compose, snapshotProfile } from '../domain/compose.js';
import { pack, unpack, merge } from '../domain/transfer.js';
import { decisionMessages } from '../domain/decision.js';
import { focusedMessages, conciseRules } from '../domain/focus.js';
import { messages } from '../domain/semantic.js';

function fixture() {
    const item = original('control');
    item.profile.waivers = [
        { rule: 'T211', text: '  仅转述上一轮原话  ', enabled: true },
        { rule: 'T211', text: '停用的条件', enabled: false },
    ];
    return place({ ...loadLibrary(), selected: ['control', 'betrayal'] }, item);
}
test('custom exceptions are scoped to a selected rule in all AI modes', () => {
    const state = fixture();
    const { rules } = compose(state);
    const packet = { items: [], partial: false };
    for (const request of [
        decisionMessages(packet, rules, 'avoid'),
        decisionMessages(packet, rules, 'oneshot'),
        focusedMessages([], [], rules, null),
        messages([], rules, 'test'),
    ]) {
        const data = JSON.parse(request[1].content);
        assert.deepEqual(
            data.rules.filter((r) => r.exceptions).map((r) => [r.id, r.exceptions]),
            [['T211', ['仅转述上一轮原话']]],
        );
        assert.ok(!request[1].content.includes('停用的条件'));
    }
    assert.ok(compose({ ...state, selected: ['betrayal'] }).rules.every((r) => !r.exceptions));
    assert.equal(
        conciseRules([{ id: 'custom-1', label: 'a', exclusions: '已有例外' }])[0].exclusions,
        '已有例外',
    );
});
test('deduplicate enabled clauses across profiles, preserve disabled ones on transfer', () => {
    const state = fixture();
    const entry = state.items.find((i) => i.id === 'control');
    const copy = structuredClone(entry);
    copy.id = 'new-copy';
    copy.profile.waivers.push({ rule: 'T211', text: '另一种情况', enabled: true });
    const combined = place(state, copy);
    combined.selected.push(copy.id);
    const snapshot = snapshotProfile(combined, '快照');
    assert.equal(snapshot.waivers.length, 2);
    assert.deepEqual(unpack(pack([entry]))[0], entry);
    assert.equal(merge(state, [entry]).stats.skipped, 1);
    assert.equal(merge(state, [copy], () => 'copy').stats.added, 1);
    assert.equal(merge(loadLibrary(), [entry], () => 'replace').stats.updated, 1);
});
test('unknown targets, repeated and malformed exceptions cannot overwrite stored settings', () => {
    const entry = original('ntr');
    const state = loadLibrary();
    const row = { rule: 'T037', text: '情况', enabled: true };
    for (const waivers of [
        [row, row],
        [{ ...row, text: ' ' }],
        [{ ...row, rule: 'unknown' }],
        [{ ...row, enabled: 'false' }],
        [{ ...row, text: 'x'.repeat(301) }],
    ]) {
        entry.profile.waivers = waivers;
        assert.throws(() => place(state, entry));
    }
    assert.deepEqual(state, loadLibrary());
});
