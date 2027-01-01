import test from 'node:test';
import assert from 'node:assert/strict';
import { combineReview } from '../domain/focus.js';

test('conflicting review cannot reuse an explanation for a stronger conclusion', () => {
    const hit = { state: 'confirmed', rule: { id: 'third' }, summary: '角色已经介入双方关系。' };
    const row = { hits: [hit], dismissed: [], type: 'read' };
    const result = combineReview(row, { ...row, hits: [{ ...hit, state: 'optional' }] });
    assert.equal(result.hits[0].state, 'pending');
    assert.ok(!result.hits[0].summary);
});
