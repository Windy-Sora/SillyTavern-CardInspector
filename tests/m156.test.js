import test from 'node:test';
import assert from 'node:assert/strict';
import { focusSpecialist } from '../domain/specialist-focus.js';
import { builtins } from '../domain/specialist-templates.js';
import { prepareSpecialist } from '../app/specialist.js';
const spec = (id, lang = 'zh') => builtins(lang).find((x) => x.id === id).value;
const base = [
    { role: 'system', content: 'test' },
    { role: 'user', content: '{"materials":[],"format":"rows"}' },
];
const material = (id, body) => ({ id, origin: 'lore', fields: [['content', body]] });
const filler = Array.from({ length: 40 }, (_, n) => material('E' + n, 'A quiet room.'));
const focus = (items, value = spec('gore'), room = 3000) => focusSpecialist(base, items, value, room);
const payload = (messages) => JSON.parse(messages[1].content);
test('all four topics use their own bilingual cues, bounded by the original request budget', () => {
    for (const [id, text] of [
        ['gore', 'The ritual requires a disturbing body mutation'],
        ['crime', 'Someone stole the ledger'],
        ['history', 'They dated last year'],
        ['gross', 'The parasite spread by contact'],
    ]) {
        const items = [...filler, material('E40', text)];
        for (const lang of ['zh', 'en']) {
            const value = spec(id, lang);
            assert.deepEqual(payload(focus(items, value)).focus, [['E40', text]]);
            assert.equal(focus(items, value, 10), base);
            assert.equal(focus(items, { ...value, instruction: 'my custom rule' }), base);
        }
    }
});
test('focus excludes metadata and isolated disabled entries, includes active Ruby prompts', () => {
    const items = [
        ...filler,
        {
            ...material('E40', 'ordinary text'),
            fields: [
                ['comment', '伤口'],
                ['item', '身体异变'],
            ],
        },
        { ...material('E41', '异变'), disabled: true },
        { ...material('E42', '仪式会导致身体异变'), disabled: true },
        { id: 'T1', prompts: ['E42'] },
    ];
    const before = structuredClone(items);
    assert.deepEqual(payload(focus(items)).focus, [['E42', '仪式会导致身体异变']]);
    assert.deepEqual(items, before);
});
test('late conditional events rank above repeated inventory names, without hiding the full book', async () => {
    const entries = Array.from({ length: 80 }, (_, id) => ({ id, content: '遗体材料编号' + id }));
    entries.push({ id: 80, content: '仪式会导致身体异变。' });
    const plan = await prepareSpecialist({
        reader: { card: () => ({ description: 'example' }), book: () => ({ entries }) },
        selection: { avatar: 'sample', books: ['book'] },
        value: spec('gore'),
        signal: new AbortController().signal,
        language: 'zh',
    });
    const data = payload(plan.messages);
    assert.equal(data.materials.length, 82);
    assert.equal(data.focus.length, 12);
    assert.equal(data.focus[0][0], 'E81');
    assert.equal(
        plan.chars,
        plan.messages.reduce((n, m) => n + m.content.length, 0),
    );
    assert.equal(plan.batches, undefined);
});
test('no local match cannot authorize a verdict, and repetition is not extra evidence', () => {
    assert.equal(payload(focus(filler)).focus, undefined);
    const data = payload(
        focus([...filler, material('E44', '没有受伤出血'), material('E45', '没有受伤出血')]),
    );
    assert.equal(data.focus.length, 1);
    assert.equal(data.rows, undefined);
});
