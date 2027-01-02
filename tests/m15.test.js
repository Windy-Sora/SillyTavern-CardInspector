import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeSlice } from '../app/time-slice.js';
import { scan } from '../app/scan.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { firstRequest } from '../app/preflight.js';
import { CapacityError, checkSize } from '../app/capacity.js';
import { extract } from '../domain/sources.js';
import { activeRules, createProfile } from '../domain/profiles.js';
import { prepareSpecialist } from '../app/specialist.js';
import { builtins } from '../domain/specialist-templates.js';

const signal = new AbortController().signal;
const rules = activeRules(createProfile('test', 1)).slice(0, 1);
const read = (mode, entries) =>
    scan(
        { card: () => ({ description: 'test' }), book: () => ({ entries }) },
        { avatar: 'a', books: ['b'], mode, indexed: true },
        rules,
        signal,
    );

test('yield on elapsed time and check cancellation after a pause', async () => {
    let now = 0,
        waits = 0;
    const ctrl = new AbortController();
    const step = timeSlice(ctrl.signal, {
        now: () => now,
        pause: async () => {
            waits++;
            now += 70;
            if (waits === 2) ctrl.abort();
        },
    });
    for (let n = 0; n < 150000; n++) assert.equal(step(), null);
    now += 9;
    await step();
    assert.equal(step(), null);
    now += 9;
    await assert.rejects(step(), { name: 'AbortError' });
    assert.equal(waits, 2);
});
test('batched keywords preserve order, repetition, secondary keys and last hint', async () => {
    const keys = Array.from({ length: 117463 }, (_, i) => 'key' + i);
    keys[1] = keys[0];
    keys[keys.length - 1] = 'last-record';
    const entry = { content: 'main', key: keys, keysecondary: keys.slice(0, 257) };
    const input = { kind: 'external', data: { entries: [entry] } };
    const { fragments } = extract(input, true, null, true);
    assert.ok(fragments.length < 1000);
    for (const key of ['key', 'keysecondary']) {
        const values = fragments
            .filter((f) => f.path.includes('/' + key + '/'))
            .flatMap((f) => f.text.split('\n'));
        assert.deepEqual(values, entry[key]);
    }
    const small = { kind: 'external', data: { entries: [{ ...entry, key: keys.slice(0, 200) }] } };
    assert.equal(extract(small).fragments[2].path, '/entries/0/key/1');
    const report = await scan(
        { card: () => ({ description: 'test' }), book: () => input.data },
        { avatar: 'test', books: ['b'], indexed: true, mode: 'avoid' },
        [{ ...rules[0], hints: ['last-record'] }],
        signal,
    );
    assert.equal(report.hits.length, 1);
    assert.ok(report.index.sources.some((s) => s.meta.field === 'triggerKeys'));
    assert.equal(report.hits[0].fragment.text.slice(report.hits[0].start, report.hits[0].end), 'last-record');
});
test('mixed keyword types keep individual paths and signal malformed values', () => {
    const key = Array(140).fill('x');
    key[57] = 1;
    const { gaps, fragments } = extract(
        { kind: 'external', data: { entries: [{ content: 'main', key }] } },
        true,
        null,
        true,
    );
    assert.ok(gaps.length);
    assert.equal(fragments.at(-1).path, '/entries/0/key/139');
});
test('preflight predicts actual first request size for each mode and language', async () => {
    for (const mode of ['avoid', 'oneshot', 'focused']) {
        const report = await read(mode, [{ content: 'A small sample', key: ['test'] }]);
        const plan = analysisPlan(report, mode);
        for (const lang of ['zh', 'en']) {
            const preview = firstRequest(plan, report, rules, lang);
            let size;
            const route = {
                model: 'mock',
                reportLanguage: lang,
                async client(body) {
                    size ??= body.messages.reduce((n, m) => n + m.content.length, 0);
                    return { choices: [{ finish_reason: 'stop', message: { content: '{}' } }] };
                },
            };
            await analyze({ plan, report, rules, signal, route });
            assert.equal(preview.chars, size, mode + ' ' + lang);
            assert.ok(preview.tokens > 0);
        }
    }
});
test('check serialized size including overhead, unit limit, and oversized specialists', async () => {
    const report = await read('oneshot', [{ content: '书'.repeat(551000) }]);
    const stats = firstRequest(analysisPlan(report, 'oneshot'), report, rules, 'zh');
    assert.ok(stats.chars > stats.limit);
    checkSize(600, 600, 'units');
    assert.throws(() => checkSize(601, 600, 'units'), CapacityError);
    const large = await prepareSpecialist({
        reader: { card: () => ({ description: 'a'.repeat(480001) }) },
        selection: { avatar: 'a', books: [] },
        value: builtins()[0].value,
        signal,
    });
    assert.equal(large.batches.length, 2);
    assert.ok(large.batches.every((batch) => batch.chars <= 480000));
});
