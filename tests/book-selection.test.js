import test from 'node:test';
import assert from 'node:assert/strict';
import { bookSelection } from '../domain/book-selection.js';

test('failed first listing restores the linked book on retry without scanning unavailable names', () => {
    for (const names of [undefined, [], ['other']]) {
        const initial = bookSelection(names, 'linked');
        assert.equal(initial.unavailable, true);
        assert.deepEqual(initial.selected(), []);
        const retry = bookSelection(['linked'], 'linked', [...initial.wanted]);
        assert.equal(retry.unavailable, false);
        assert.deepEqual(retry.selected(), ['linked']);
    }
});
test('partial listings preserve additional books and respect explicit opt-outs', () => {
    const first = bookSelection(['linked', 'extra'], 'linked');
    first.wanted.delete('linked');
    first.wanted.add('extra');
    const partial = bookSelection(['linked'], 'linked', [...first.wanted]);
    assert.deepEqual(partial.selected(), []);
    assert.equal(partial.unavailable, true);
    const retry = bookSelection(['linked', 'extra'], 'linked', [...partial.wanted]);
    assert.deepEqual(retry.selected(), ['extra']);
    assert.equal(retry.unavailable, false);
    assert.deepEqual(bookSelection(['linked'], 'linked', []).selected(), []);
});
