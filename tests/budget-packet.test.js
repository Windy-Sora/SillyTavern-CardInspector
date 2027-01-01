import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetPacket } from '../domain/budget-packet.js';
import { decisionMessages, decisionPacket } from '../domain/decision.js';

const unit = (id, ...texts) => ({
    kind: 'field',
    data: { id, fields: [], disabled: false },
    sources: texts.map((text, i) => ({
        fragment: { text },
        meta: { field: i ? 'description' : 'scenario', ref: id + i },
    })),
});
const task = { kind: 'task', data: { id: 'T1', prompts: ['E1'], inputs: [] } };
const size = (p) => decisionMessages(p, [], 'avoid').reduce((n, m) => n + m.content.length, 0);
test('exact serialized budget includes tasks, escaped fields, separators and complete marker', () => {
    const units = [unit('E1', '引号"和反斜杠\\\n'.repeat(20), '💻'.repeat(90)), task, unit('E2', 'abc')];
    const full = decisionPacket(units, []);
    const limit = size(full);
    assert.deepEqual(budgetPacket(units, [], [], limit), full);
    assert.equal(budgetPacket(units, [], [], limit - 1).partial, true);
    for (let cap = limit - 600; cap <= limit; cap++) {
        const p = budgetPacket(units, [], [], cap);
        if (p.spans.size) assert.ok(size(p) <= cap);
        assert.ok(p.items.includes(task.data));
    }
});
test('one character over no longer drops a whole tier; short late passages can fit', () => {
    const units = [unit('F0', '甲'.repeat(160 * 72))];
    const budget = size(decisionPacket(units, [])) - 1;
    const p = budgetPacket(units, [], [], budget);
    assert.equal(p.spans.size, 71);
    const mixed = [unit('F0', '甲'.repeat(320) + '尾')];
    const q = budgetPacket(mixed, [], [], size(decisionPacket(mixed, [], 1)) + 12);
    assert.deepEqual([...q.spans.keys()], [1, 3]);
    assert.equal(q.partial, true);
});
test('keep the 96 passage ceiling, priority signals and original evidence ids', () => {
    const units = [unit('F0', '甲'.repeat(160 * 120))];
    const hits = [{ fragment: units[0].sources[0].fragment, start: 160 * 119, rule: { severity: 'block' } }];
    const p = budgetPacket(units, hits, [], 20000);
    assert.equal(p.spans.size, 96);
    assert.ok(p.spans.has(120) && p.spans.has(119));
    assert.deepEqual(p, decisionPacket(units, hits));
    assert.equal(budgetPacket(units, hits, [], 1).spans.size, 0);
});
