import test from 'node:test';
import assert from 'node:assert/strict';
import { fullCoverage, fullReceipt, readFullResponse, receiptIssue } from '../domain/oneshot.js';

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

test('individual dispositions distinguish task IDs from similarly named rules', () => {
    const selected = [
        { id: 'T210', label: '固定关系开局' },
        { id: 'T290', label: '合租室友' },
        { id: 'T296', label: '邻居关系' },
    ];
    const findings = [
        { rule: 'T210', state: 'confirmed', refs: [1], scope: 'other' },
        { rule: 'T296', state: 'confirmed', refs: [1], scope: 'other' },
    ];
    const raw = { checked: ids, verdicts: [...findings, { rule: 'T290', state: 'clear' }] };
    const parsed = readFullResponse(raw);
    assert.deepEqual(parsed, { checked: ids, hits: findings, clear: ['T290'] });
    assert.ok(fullCoverage(items, selected, parsed));
    const missing = readFullResponse({ ...raw, verdicts: findings });
    assert.match(receiptIssue(items, selected, missing), /合租室友/);
    assert.deepEqual(missing.hits, findings);
    assert.match(receiptIssue(items, selected, { ...parsed, checked: ids.map((id) => ({ id })) }), /材料/);
    assert.equal(fullCoverage(items, selected, readFullResponse({ ...raw, verdicts: [] })), false);
});
test('malformed, duplicate, conflicting and mixed dispositions never count as clean', () => {
    const clear = { rule: 'third', state: 'clear' };
    for (const value of [
        null,
        [null],
        [clear, clear],
        [clear, { ...clear, state: 'pending' }],
        [{ ...clear, refs: [2] }],
        [{ state: 'clear' }],
    ])
        assert.throws(() => readFullResponse({ verdicts: value }));
    for (const old of [{ clear: [] }, { hits: [] }])
        assert.throws(() => readFullResponse({ ...old, verdicts: [clear] }));
    const packet = readFullResponse({
        checked: ids,
        verdicts: [clear, { rule: 'invented', state: 'clear' }],
    });
    assert.equal(fullCoverage(items, rules, packet), false);
    assert.deepEqual(readFullResponse(receipt), receipt);
});
