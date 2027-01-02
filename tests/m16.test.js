import test from 'node:test';
import assert from 'node:assert/strict';
import { cardChoices, matchingCards } from '../domain/card-choices.js';
const cards = [
    { id: 'A.png', label: '山间来信', lastChat: 3 },
    { id: 'B.png', label: '山间来信', added: 30 },
    { id: 'C.png', label: '山信', lastChat: 1 },
];
test('search recognizes filename, normalized characters and ordered fragments without reordering the catalog', () => {
    const ids = (q, order = 'recent', recent = []) => matchingCards(cards, q, order, recent).map((c) => c.id);
    assert.deepEqual(ids('山信'), ['C.png', 'A.png', 'B.png']);
    assert.deepEqual(ids('ｂ．ＰＮＧ'), ['B.png']);
    assert.deepEqual(ids('', 'recent', ['B.png']), ['B.png', 'A.png', 'C.png']);
    assert.equal(ids('', 'added')[0], 'B.png');
    assert.equal(cards[0].id, 'A.png');
});
test('explicit book choices survive reopening but are invalidated by a changed main binding', () => {
    const storage = new Map();
    const api = { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) };
    const m = cardChoices(api);
    m.pick('A');
    m.pick('B');
    m.pick('A');
    m.set('A', 'linked', { books: [], embedded: false });
    m.set('B', 'linked', { books: ['extra'], embedded: true });
    const next = cardChoices(api);
    assert.deepEqual(next.recent(), ['A', 'B']);
    assert.deepEqual(next.get('A', 'linked'), { avatar: 'A', books: [], embedded: false });
    assert.equal(next.get('A', 'new'), undefined);
    next.set('A', null, null);
    assert.equal(cardChoices(api).get('A', 'linked'), undefined);
    assert.deepEqual(next.get('B', 'linked').books, ['extra']);
});
test('unavailable storage still permits bounded session choices', () => {
    const m = cardChoices({
        getItem: () => '{',
        setItem() {
            throw Error('quota');
        },
    });
    for (let i = 0; i < 60; i++) {
        m.pick(String(i));
        m.set(String(i), 'l', { books: [], embedded: true });
    }
    assert.equal(m.recent().length, 20);
    assert.equal(m.get('0', 'l'), undefined);
    assert.ok(m.get('59', 'l'));
});
