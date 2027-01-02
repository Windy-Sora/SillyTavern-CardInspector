import test from 'node:test';
import assert from 'node:assert/strict';
import { quickGrant, batchMemory, connectionKey } from '../app/scan-session.js';
import { scan } from '../app/scan.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { activeRules, createProfile } from '../domain/profiles.js';

test('trusted quick checks require the exact connection, bounded plan and remaining allowance', () => {
    const grant = quickGrant();
    const route = { identity: 'endpoint', model: 'test' };
    const key = connectionKey(route, 'current');
    const plan = { mode: 'avoid', requests: 2, chars: 25000, output: 6144 };
    const run = (tokens = 8000, p = plan, id = key) => grant.use(id, p, { tokens });
    assert.equal(run(), false);
    assert.equal(connectionKey({ ...route, identity: 'preview' }), null);
    assert.throws(() => grant.grant(key, 0));
    grant.grant(key, 8000);
    assert.equal(run(8001), false);
    for (const edit of [{ mode: 'focused' }, { chars: 25001 }, { requests: 3 }, { output: 6145 }])
        assert.equal(run(1, { ...plan, ...edit }), false);
    for (let i = 0; i < 5; i++) assert.equal(run(), true);
    assert.equal(run(), false);
    grant.grant(key, 8000);
    assert.equal(run(1, plan, connectionKey({ ...route, model: 'new' }, 'current')), false);
    assert.equal(run(), false);
});
test('verified deep batches are replayed only with identical request and context', async () => {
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
        let calls = 0,
            hits = 0;
        const route = {
            model: 'test',
            memory: { scope, cache, use, hit: () => hits++ },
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
                return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] };
            },
        };
        const result = await analyze({ report, plan, route, rules, signal });
        assert.equal(result.complete, true);
        assert.equal(result.usage.calls, calls);
        return [calls, hits];
    }
    assert.deepEqual(await run(), [2, 0]);
    assert.deepEqual(await run(), [0, 2]);
    assert.deepEqual(await run('edit'), [1, 1]);
    assert.deepEqual(await run('edit', 'other'), [2, 0]);
    assert.deepEqual(await run('edit', 'same', false), [2, 0]);
    assert.deepEqual(await run('edit', 'same', true, 'New town'), [2, 0]);
    cache.clear();
    assert.deepEqual(await run(), [2, 0]);
});
