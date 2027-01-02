import test from 'node:test';
import assert from 'node:assert/strict';
import {
    reportCache,
    captureSources,
    reportKeys,
    canReuseScan,
    canReuseAnalysis,
} from '../app/report-cache.js';

const input = {
    selection: { avatar: 'A.png', embedded: true, books: ['Town'] },
    versions: ['a', 'b'],
    mode: 'avoid',
    rules: [{ id: 'rule', summary: 'one' }],
    strictness: 'standard',
    policy: { group: false },
    choice: 'custom',
    route: { model: 'test', identity: 'endpoint' },
    locale: 'zh',
};
const item = {
    avatar: 'A.png',
    title: 'Scan',
    verdict: 'Found',
    details: 'Reason',
    model: 'test',
    key: 'ok',
};
function memory() {
    let rows = [];
    return async (mutate) => (rows = mutate(rows));
}
test('effective settings including report language and source scope partition cache entries', async () => {
    const key = await reportKeys(input);
    assert.match(key.zh, /^[a-f0-9]{64}$/);
    assert.notEqual(key.zh, key.en);
    assert.deepEqual(await reportKeys(structuredClone(input)), key);
    for (const update of [
        { selection: { ...input.selection, avatar: 'B.png' } },
        { selection: { ...input.selection, embedded: false } },
        { selection: { ...input.selection, books: ['Other'] } },
        { mode: 'oneshot' },
        { mode: 'focused' },
        { strictness: 'strict' },
        { policy: { group: true } },
        { rules: [{ id: 'rule', summary: 'two' }] },
        { route: { ...input.route, identity: 'other' } },
        { route: { ...input.route, model: 'other' } },
        { route: { ...input.route, thinking: true } },
        { choice: 'another' },
        { locale: 'en' },
        { version: 'next' },
        { versions: ['a', 'changed'] },
        { versions: ['changed', 'b'] },
    ])
        assert.notEqual((await reportKeys({ ...input, ...update })).zh, key.zh);
    for (const update of [{ versions: [null, 'b'] }, { versions: ['a'] }, { route: { model: 'test' } }])
        assert.deepEqual(await reportKeys({ ...input, ...update }), {});
});
test('template changes invalidate a specialist even with the same display name', async () => {
    const run = (instruction) =>
        reportKeys({ ...input, mode: 'specialist', template: { name: 'custom', instruction } });
    assert.notEqual((await run('first')).zh, (await run('second')).zh);
});
test('source capture uses full saved data, including Ruby and disabled entries, without second reads', async () => {
    let calls = 0;
    async function capture(prompt, book) {
        const data = captureSources({
            card: async () => {
                calls++;
                return { extensions: { RubyAnalyzer: { prompt } } };
            },
            book: async () => ({ disabled: true, content: book }),
        });
        await data.reader.card('a');
        await data.reader.book('b');
        return data.versions;
    }
    const first = await capture('task1', 'private');
    assert.deepEqual(first, await capture('task1', 'private'));
    assert.notDeepEqual(first, await capture('task2', 'private'));
    assert.notDeepEqual(first, await capture('task1', 'edit'));
    assert.equal(calls, 4);
    assert.ok(!JSON.stringify(first).includes('private'));
});
test('only verified reports match and sampled results retain their original mode', () => {
    const report = { gaps: [], inputErrors: [] },
        ok = { complete: true, findings: [], errors: [] };
    assert.ok(canReuseScan(ok, report, 'oneshot'));
    assert.ok(canReuseScan({ ...ok, complete: false, decision: { sampled: true } }, report, 'avoid'));
    assert.ok(canReuseScan({ ...ok, insights: { overview: 'done' } }, report, 'focused'));
    for (const changes of [
        { errors: ['failure'] },
        { complete: false },
        { decision: { failed: true } },
        { decision: { all: false } },
    ])
        assert.ok(!canReuseScan({ ...ok, ...changes }, report, 'oneshot'));
    assert.ok(!canReuseScan(ok, { ...report, gaps: ['bad'] }, 'avoid'));
    assert.ok(!canReuseScan({ ...ok, insights: { notice: 'lost' } }, report, 'focused'));
    const verified = { text: 'ok', status: 'present', completed: 2 },
        plan = { batches: [{}, {}] };
    assert.ok(canReuseAnalysis(verified, plan, true));
    for (const changes of [
        { partial: true },
        { invalid: true },
        { negativeFailed: true },
        { reviewFailed: true },
        { completed: 1 },
        { status: null },
    ])
        assert.ok(!canReuseAnalysis({ ...verified, ...changes }, plan, true));
    assert.ok(canReuseAnalysis({ text: 'custom' }, {}, false));
});
test('history survives a new panel, updates local repairs in place and stores no request objects', async () => {
    const store = memory(),
        a = reportCache(store),
        keys = { zh: item.key };
    await a.save('a', { ...item, incomplete: true, client: () => {}, request: 'sensitive' });
    assert.equal((await a.find(keys)).zh, undefined);
    await a.save('a', { ...item, credential: 'sensitive' });
    const b = reportCache(store);
    assert.equal((await b.find(keys)).zh.details, 'Reason');
    assert.equal((await b.list()).length, 1);
    assert.ok(!JSON.stringify(await b.list()).includes('sensitive'));
    await b.remove('a');
    assert.equal((await a.find(keys)).zh, undefined);
    await a.save('a', item);
    await b.clear();
    assert.deepEqual(await a.list(), []);
});
test('bounded history handles expiry, corrupted entries, oversized output and queued deletion', async () => {
    let time = 100;
    const store = memory(),
        a = reportCache(store, () => time);
    await store(() => [null, {}, 123]);
    for (let i = 0; i < 55; i++) await a.save(String(i), item);
    assert.equal((await a.list()).length, 50);
    assert.equal((await a.list())[0].id, '54');
    time += 30 * 86400000;
    assert.deepEqual(await a.list(), []);
    await a.save('long', { ...item, details: 'T'.repeat(120001) });
    assert.equal((await a.find({ zh: item.key })).zh, undefined);
    await Promise.all([a.save('a', item), a.clear()]);
    assert.deepEqual(await a.list(), []);
});
test('storage failures degrade to session-only reports', async () => {
    let calls = 0;
    const a = reportCache(async (change) => {
        if (++calls === 1) throw Error('unavailable');
        return change([]);
    });
    await a.save('x', item);
    assert.equal((await a.list()).length, 1);
    assert.ok(a.unavailable());
});
