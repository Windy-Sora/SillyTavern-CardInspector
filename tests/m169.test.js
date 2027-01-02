import test from 'node:test';
import assert from 'node:assert/strict';
import { batchMemory } from '../app/scan-session.js';
import { scan } from '../app/scan.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { activeRules, createProfile } from '../domain/profiles.js';

test('a successful fill backfills the batch and changed repair input cannot reuse stale rows', async () => {
    const rules = activeRules(createProfile('test', 1)).slice(0, 1);
    const signal = new AbortController().signal;
    const cache = batchMemory();
    async function run(change = '', scope = 'same', use = true, description = 'Small town') {
        const reader = {
            card: () => ({ description }),
            book: () => ({
                entries: Array.from({ length: 10 }, (_, id) => ({
                    id,
                    content: 'a'.repeat(62000) + id + (id === 9 ? change : ''),
                })),
            }),
        };
        const report = await scan(
            reader,
            { avatar: 'a', books: ['b'], indexed: true, mode: 'focused' },
            rules,
            signal,
        );
        const plan = analysisPlan(report, 'focused');
        let skipped = 0;
        let calls = 0,
            hits = 0;
        const route = {
            model: 'test',
            memory: {
                scope,
                cache,
                use,
                hit: (n) => {
                    hits++;
                    skipped += n;
                },
            },
            async client(body) {
                calls++;
                const { materials, targets } = JSON.parse(body.messages[1].content);
                const data = {
                    rows: targets.map((id) => [
                        id,
                        'read',
                        materials.find((m) => m.id === id).fields[0][1][0][0],
                        [],
                    ]),
                    clear: rules.map((r) => r.id),
                    hits: [],
                };
                if (targets.includes('F0') && targets.length > 1)
                    data.rows = data.rows.filter((r) => r[0] !== 'F0');
                return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] };
            },
        };
        const result = await analyze({ report, plan, route, rules, signal });
        assert.equal(result.complete, true);
        assert.equal(result.usage.calls, calls);
        assert.equal(skipped > 0, hits > 0);
        return [calls, hits];
    }
    assert.deepEqual(await run(), [3, 0]);
    assert.deepEqual(await run(), [0, 2]);
    assert.deepEqual(await run('edit'), [1, 1]);
    assert.deepEqual(await run('edit', 'other'), [3, 0]);
    assert.deepEqual(await run('edit', 'same', false), [3, 0]);
    assert.deepEqual(await run('edit', 'same', true, 'New town'), [3, 0]);
    cache.clear();
    assert.deepEqual(await run(), [3, 0]);
});

import { adaptiveLimit } from '../app/material-batches.js';
import { reviewQueue } from '../domain/focus.js';
import { incremental } from '../app/incremental.js';
test('only dense large inputs are split early', () => {
    assert.equal(adaptiveLimit(80, 300000, 0, 600), 600);
    assert.equal(adaptiveLimit(226, 5000, 0, 600), 600);
    assert.equal(adaptiveLimit(226, 5000, 12000, 600), 160);
    assert.equal(adaptiveLimit(226, 120000, 0, 600), 160);
});
test('optional events and cross-batch dependencies are rechecked together', () => {
    const a = [0, 1, 2].map((i) => ({
        id: 'E' + i,
        kind: 'entry',
        data: {},
        sources: [{ fragment: { text: 'scene' }, meta: { ref: i } }],
        links: [],
    }));
    a[0].links = ['E2'];
    const done = new Map(a.map((u) => [u.id, { hits: [], dismissed: [] }]));
    const groups = [{ targets: a.slice(0, 2) }, { targets: a.slice(2) }];
    const hits = [{ ref: 2, state: 'optional', rule: { id: 'third' } }];
    assert.deepEqual(
        reviewQueue(a, done, hits, [], groups).map((u) => u.id),
        ['E0', 'E2'],
    );
});
test('a partial receipt stays out of cache and a changed repair is fetched again', async () => {
    const cache = batchMemory(),
        done = new Map(),
        signal = new AbortController().signal;
    const use = incremental({ scope: 'x', cache, use: true, hit() {} }, done);
    const targets = [{ id: 'E1' }],
        body = { messages: [{ content: 'one' }] };
    const receipt = use.begin(targets);
    await use.request(receipt, true, body, signal, async () => ({ rows: [] }));
    use.commit(receipt);
    assert.equal(cache.read(receipt.key), null);
    const fill = { choices: [{ finish_reason: 'stop', message: { content: 'ok' } }] };
    await use.request(receipt, false, { part: 1 }, signal, async () => fill);
    done.set('E1', {});
    use.commit(receipt);
    const next = use.begin(targets);
    await use.request(next, true, body, signal, () => assert.fail());
    assert.deepEqual(await use.request(next, false, { part: 1 }, signal, () => assert.fail()), fill);
    let n = 0;
    await use.request(next, false, { part: 2 }, signal, async () => {
        n++;
        return fill;
    });
    assert.equal(n, 1);
});
