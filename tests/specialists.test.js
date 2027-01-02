import test from 'node:test';
import assert from 'node:assert/strict';
import { saveItem, definition, searchItems, readLibrary, capacity } from '../domain/specialists.js';
import { stageImport, exportItems, importItems, byteLimit } from '../domain/specialist-transfer.js';
import { prepareSpecialist, singleRequest } from '../app/specialist.js';

const alpha = { name: 'Alpha', author: 'Creator', instruction: 'History\r\nSummary' };
const beta = { name: 'Beta', instruction: 'Timeline', options: { citations: true, language: 'en' } };
const saved = saveItem([], alpha);
const both = saveItem(saved, beta);

test('specialists: edit by stable ID, search, validate storage and reject duplicate drafts', () => {
    const edited = saveItem(saved, { ...alpha, name: 'Edited' }, saved[0].id);
    assert.equal(edited[0].id, saved[0].id);
    assert.equal(saved[0].value.name, 'Alpha');
    for (const q of ['ＣＲＥＡＴＯＲ', 'Edited', 'summary']) assert.deepEqual(searchItems(edited, q), edited);
    assert.deepEqual(readLibrary({ version: 1, items: edited }), edited);
    assert.throws(() => readLibrary({ version: 2, items: edited }));
    assert.throws(() => saveItem(saved, beta, 'unknown'));
    assert.throws(() => saveItem(saved, { ...alpha, name: 'Another', instruction: 'History\nSummary' }));
    assert.throws(() => saveItem(saved, { ...beta, name: 'alpha' }));
    assert.throws(() => saveItem(both, beta, saved[0].id));
});
test('single and batch transfer contain no local IDs; repeats and intra-file duplicates skipped', () => {
    for (const items of [saved, both]) {
        const json = exportItems(items);
        assert.ok(!json.includes(saved[0].id));
        const values = importItems(json);
        assert.deepEqual(
            values,
            items.map((i) => i.value),
        );
        const stage = stageImport([], values.concat(values));
        assert.equal(stage.items.length, items.length);
        assert.equal(stageImport(items, values).items, items);
    }
});
test('same name defaults to rename, skip and replace are explicit and atomic', () => {
    const incoming = [definition({ ...beta, name: 'Alpha' })];
    assert.equal(stageImport(saved, incoming).items[1].value.name, 'Alpha (2)');
    assert.equal(stageImport(saved, incoming, ['skip']).items, saved);
    assert.deepEqual(stageImport(saved, incoming, ['replace']).items, [
        { id: saved[0].id, value: incoming[0] },
    ]);
    assert.equal(saved[0].value.instruction, alpha.instruction);
    const full = Array.from({ length: capacity }, (_, i) => ({
        id: String(i),
        value: definition({ name: String(i), instruction: String(i) }),
    }));
    const change = [definition({ ...beta, name: '0' })];
    assert.equal(stageImport(full, change).full, true);
    assert.equal(stageImport(full, change, ['replace']).full, false);
});
test('imports refuse unknown keys, executable settings, invalid limits and partial batches', () => {
    const data = JSON.parse(exportItems(saved));
    for (const extra of [
        { id: 'evil' },
        { url: 'remote' },
        { script: 'external' },
        { options: { key: 'secret' } },
        { version: 2 },
        { instruction: ' ' },
        { options: { maxOutputTokens: 0 } },
        { items: [alpha] },
    ]) {
        assert.throws(() => importItems(JSON.stringify({ ...data, ...extra })));
    }
    const batch = JSON.parse(exportItems(both));
    batch.items.push({ name: 'empty' });
    assert.throws(() => importItems(JSON.stringify(batch)));
    assert.throws(() => importItems('x'.repeat(byteLimit + 1)));
    assert.throws(() => importItems('not JSON'));
});
const reader = {
    card: () => ({
        description: 'MAIN',
        extensions: {
            regex_scripts: [
                { findRegex: 'PRIVATE', replaceString: '<script>PRIVATE</script><p>REPLACEMENT</p>' },
            ],
        },
        character_book: { entries: [{ id: 1, keys: ['a'], content: 'INSIDE' }] },
    }),
    book: () => ({ entries: { 10: { uid: 10, key: ['b'], content: 'OUTSIDE' } } }),
};
const selection = { avatar: 'private-card.png', books: ['private-world'], embedded: true };
const signal = new AbortController().signal;
const prepare = (extra = {}) =>
    prepareSpecialist({ reader, selection, value: beta, signal, language: 'zh', ...extra });
test('standalone specialist reads selected sources only, even without any risk filters', async () => {
    const plan = await prepare();
    const raw = plan.messages[1].content;
    for (const word of ['MAIN', 'INSIDE', 'OUTSIDE', 'REPLACEMENT', 'Timeline'])
        assert.ok(raw.includes(word), word);
    assert.doesNotMatch(raw, /PRIVATE|private-card|private-world|checks|Beta/);
    assert.match(plan.messages[0].content, /英文/);
    const only = await prepare({ selection: { ...selection, books: [], embedded: false } });
    assert.doesNotMatch(only.messages[1].content, /INSIDE|OUTSIDE/);
});
test('missing or cancelled input is rejected, oversized fields retain the selected book', async () => {
    await assert.rejects(prepare({ reader: { ...reader, book: () => null } }));
    await assert.rejects(prepare({ signal: AbortSignal.abort() }));
    await assert.rejects(prepare({ value: { name: 'empty' } }));
    const large = await prepare({
        reader: { ...reader, card: () => ({ description: 'a'.repeat(480001) }) },
        selection: { ...selection, embedded: false },
    });
    assert.ok(large.batches.length >= 2);
    assert.ok(large.batches.some((batch) => batch.messages[1].content.includes('OUTSIDE')));
    assert.ok(large.batches.every((batch) => batch.chars <= 480000));
});
test('one grant permits one model request, including concurrent submissions', async () => {
    let count = 0;
    const send = singleRequest(await prepare(), {
        model: 'test',
        client: async (body, _, stage) => {
            count++;
            assert.equal(stage, 'specialist');
            assert.equal(body.max_tokens, 8192);
            return {
                choices: [{ finish_reason: 'stop', message: { content: 'report' } }],
                usage: { prompt_tokens: 12, completion_tokens: 4 },
            };
        },
    });
    const pending = send(signal);
    await assert.rejects(send(signal));
    assert.deepEqual(await pending, { text: 'report', tokens: 16 });
    assert.equal(count, 1);
});
test('no implicit retries on provider errors, truncation, empty output, refusal or timeout', async () => {
    const plan = await prepare();
    const keepAlive = setInterval(() => {}, 500);
    try {
        for (const reply of [
            () => {
                throw Object.assign(Error('429'), { retryable: true });
            },
            () => ({ choices: [{ finish_reason: 'length', message: { content: 'partial' } }] }),
            () => ({ choices: [] }),
            () => ({ choices: [{ finish_reason: 'stop', message: { refusal: 'blocked' } }] }),
            () => new Promise(() => {}),
        ]) {
            let calls = 0;
            const send = singleRequest(plan, {
                client: () => {
                    calls++;
                    return reply();
                },
            });
            await assert.rejects(send(signal, 25));
            await assert.rejects(send(signal));
            assert.equal(calls, 1);
        }
    } finally {
        clearInterval(keepAlive);
    }
});
