import test from 'node:test';
import assert from 'node:assert/strict';
import { shareTriggers } from '../domain/trigger-dictionary.js';
import { scan } from '../app/scan.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { firstRequest } from '../app/preflight.js';
import { prepareSpecialist } from '../app/specialist.js';
import { builtins } from '../domain/specialist-templates.js';
import { compose } from '../domain/compose.js';
import { loadLibrary } from '../domain/library.js';

function expand(m, templates, field) {
    const products = m.triggerProducts?.[field] ?? [];
    const keys = products.flatMap(([ps, ss]) => ps.flatMap((p) => ss.map((s) => p + s)));
    for (const [id, names] of m.triggerSets?.[field] ?? []) {
        const [shapes, tails] = templates[id];
        for (const name of names)
            for (const [left, right] of shapes)
                for (const tail of tails) keys.push(left + name + right + tail);
    }
    return keys.sort();
}
function messages(materials) {
    return [
        { role: 'system', content: 's' },
        { role: 'user', content: JSON.stringify({ materials }) },
    ];
}
test('shared templates preserve duplicate triggers, secondary fields, literal exceptions and Unicode', () => {
    const items = Array.from({ length: 12 }, (_, i) => {
        const alias = '词🍵' + i;
        const stems = ['"' + alias + '"', alias, alias, "'" + alias + "' x"];
        const tails = Array.from({ length: 20 }, (_, j) => 'long-suffix-' + j);
        return {
            id: 'E' + i,
            fields: [['content', 'untouched']],
            triggerProducts: {
                key: [
                    [stems, tails],
                    [['literal'], ['']],
                ],
                keysecondary: [[stems, tails]],
            },
        };
    });
    const input = messages(items);
    const before = structuredClone(input);
    const encoded = shareTriggers(input);
    assert.deepEqual(input, before);
    assert.ok(encoded[1].content.length < input[1].content.length);
    const { materials, triggerTemplates } = JSON.parse(encoded[1].content);
    assert.equal(triggerTemplates.length, 1);
    for (const [i, m] of materials.entries()) {
        assert.deepEqual(m.fields, items[i].fields);
        for (const field of ['key', 'keysecondary'])
            assert.deepEqual(expand(m, triggerTemplates, field), expand(items[i], [], field));
    }
});
test('ordinary packets and tiny products stay untouched', () => {
    for (const input of [
        messages([]),
        messages([{ triggerProducts: { key: [[['"a"'], ['b']]] } }]),
        messages([{ triggerProducts: { key: [[['abc'], ['xyz']]] } }]),
    ])
        assert.equal(shareTriggers(input), input);
});
test('actual specialist and audit requests use the same compact inventory and preview', async () => {
    const entries = Array.from({ length: 64 }, (_, id) => {
        const name = 'alias' + id;
        const keys = ['"' + name + '"', "'" + name + "'", name]
            .flatMap((n) => Array.from({ length: 10 }, (_, i) => n + '-prefix-' + i))
            .flatMap((p) => Array.from({ length: 20 }, (_, j) => p + '-tail-' + j));
        return { id, keys, content: 'A long enough sentence for the test.' };
    });
    const reader = { card: () => ({ description: 'demo' }), book: () => ({ entries }) };
    const signal = new AbortController().signal;
    const selection = { avatar: 'demo', books: ['book'], indexed: true, mode: 'focused' };
    const { rules, policy } = compose(loadLibrary());
    const report = await scan(reader, selection, rules, signal);
    const plan = analysisPlan(report, 'focused');
    const preview = firstRequest(plan, report, rules, 'zh');
    let actual;
    await analyze({
        report,
        plan,
        rules,
        policy,
        signal,
        route: {
            model: 'mock',
            reportLanguage: 'zh',
            async client(body) {
                actual = body.messages;
                throw Error('offline');
            },
        },
    });
    assert.equal(
        preview.chars,
        actual.reduce((n, m) => n + m.content.length, 0),
    );
    const spec = await prepareSpecialist({
        reader,
        selection,
        signal,
        value: builtins()[0].value,
        language: 'zh',
    });
    for (const packet of [actual, spec.messages]) {
        const { materials, triggerTemplates } = JSON.parse(packet[1].content);
        assert.ok(triggerTemplates?.length);
        const books = materials.filter((m) => m.id.startsWith('E'));
        assert.equal(books.length, entries.length);
        for (const [i, m] of books.entries())
            assert.deepEqual(expand(m, triggerTemplates, 'keys'), [...entries[i].keys].sort());
    }
});
