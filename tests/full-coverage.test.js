import test from 'node:test';
import assert from 'node:assert/strict';
import { fullCoverage, fullReceipt } from '../domain/oneshot.js';

const ids = ['F0', 'F1', 'E2', 'E3', 'T1', 'T3'];
const items = ids.map((id) => ({ id }));
const rules = [{ id: 'breach' }, { id: 'third' }];
const receipt = {
    checked: ['F0-F1', 'E2-E3', 'T1', 'T3'],
    hits: [{ rule: 'breach' }],
    clear: ['third'],
};
const valid = (overrides) => fullCoverage(items, rules, { ...receipt, ...overrides });

test('one-shot accepts compact and explicit lists, including multiple findings for one rule', () => {
    assert.ok(valid({}));
    assert.ok(valid({ checked: ids, hits: [...receipt.hits, ...receipt.hits] }));
    assert.ok(valid({ clear: ['third', 'breach'], hits: [] }));
});

test('one-shot rejects overlapping, missing, invented and ill-formed intervals', () => {
    for (const checked of [
        ['F0-F1', 'E2-E3', 'T1-T3'],
        ['F0-E3', 'T1', 'T3'],
        ['F0-F1', 'E2-E3', 'T1', 'T1', 'T3'],
        ['F0-F1', 'E3-E2', 'T1', 'T3'],
        ['F0-F999999', 'T1', 'T3'],
        ids.slice(1),
        [...ids.slice(0, -1), null],
    ])
        assert.equal(valid({ checked }), false);
});

test('one-shot refuses silent, conflicting, duplicate or unknown rule dispositions', () => {
    for (const clear of [null, undefined, [], ['breach', 'third'], ['third', 'third'], ['third', 'unknown']])
        assert.equal(valid({ clear }), false);
});

test('short prompts list all IDs while large inventories use compact receipts', () => {
    const short = fullReceipt(items, rules);
    for (const id of [...ids, ...rules.map((r) => r.id)]) assert.ok(short.includes(JSON.stringify(id)));
    const large = Array.from({ length: 600 }, (_, i) => ({ id: 'E' + i }));
    assert.ok(!fullReceipt(large, rules).includes('E599'));
    assert.equal(fullCoverage(large, rules, { ...receipt, checked: ['E0-E599'] }), true);
});
