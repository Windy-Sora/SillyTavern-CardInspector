import test from 'node:test';
import assert from 'node:assert/strict';
import { factorKeys } from '../domain/trigger-products.js';
import { auditState } from '../app/coverage.js';
import { scan } from '../app/scan.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { prepareSpecialist, singleRequest } from '../app/specialist.js';
import { builtins } from '../domain/specialist-templates.js';
import { materialBatches } from '../app/material-batches.js';
import { activeRules, createProfile } from '../domain/profiles.js';
const signal = new AbortController().signal;
const rules = activeRules(createProfile('test', 1)).slice(0, 1);
const reader = {
    card: () => ({ description: 'A simple description.' }),
    book: () => ({
        entries: Array.from({ length: 10 }, (_, id) => ({
            id,
            content: 'Sky and ocean ' + id + ' ' + 'a'.repeat(62000),
        })),
    }),
};
const selection = { avatar: 'a', books: ['book'], indexed: true, mode: 'focused' };
function reply(data) {
    return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] };
}
test('trigger products round-trip multiplicity, punctuation and Unicode', () => {
    const keys = ['a', '🍵', '"', 'a', 'b', 'c', 'x'].flatMap((prefix) =>
        ['世界', '海洋', '🍵'].map((x) => prefix + x),
    );
    const out = factorKeys(keys).flatMap(([p, s]) => p.flatMap((a) => s.map((b) => a + b)));
    assert.deepEqual(out.sort(), keys.sort());
});
test('batching preserves task dependencies and rejects unbounded fanout', () => {
    const units = Array.from({ length: 17 }, (_, i) => ({ id: 'E' + i, links: [], data: {} }));
    units[1].links = ['E0'];
    const data = units.map(({ id }) => ({ id }));
    const batches = materialBatches(units.slice(0, 2), data, 100, 1);
    assert.equal(batches[1].material.length, 2);
    assert.throws(() => materialBatches(units, data, 100, 1), /16/);
});
test('successful audit batches survive an interruption without duplicate targets', async () => {
    const report = await scan(reader, selection, rules, signal);
    const plan = analysisPlan(report, 'focused'),
        checkpoint = auditState();
    assert.equal(plan.batches.length, 2);
    let calls = 0;
    const seen = [];
    const route = {
        model: 'fixture',
        async client(body) {
            const { materials, targets } = JSON.parse(body.messages[1].content);
            if (++calls === 2) throw Error('offline');
            seen.push(...targets);
            return reply({
                rows: targets.map((id) => [
                    id,
                    'read',
                    materials.find((m) => m.id === id).fields[0][1][0][0],
                    [],
                ]),
                clear: rules.map((r) => r.id),
                hits: [],
            });
        },
    };
    const run = () => analyze({ report, plan, checkpoint, route, rules, signal });
    assert.equal((await run()).complete, false);
    assert.equal(checkpoint.nextBatch, 1);
    assert.equal((await run()).complete, true);
    assert.deepEqual(
        seen,
        plan.units.map((u) => u.id),
    );
});
test('specialist batches preserve positive findings and never clear a partial run', async () => {
    const plan = await prepareSpecialist({
        reader,
        selection,
        value: builtins()[0].value,
        signal,
        language: 'zh',
    });
    assert.equal(plan.batches.length, 2);
    for (const state of ['present', 'absent', 'failed']) {
        let calls = 0;
        const send = singleRequest(plan, {
            model: 'test',
            async client(body) {
                const m = JSON.parse(body.messages[1].content).materials.find((x) => x.id.startsWith('E'));
                if (++calls === 2 && state === 'failed') throw Error('offline');
                return reply([[calls === 2 ? state : 'absent', m.id, 'Sky and ocean', 'Synthetic test']]);
            },
        });
        const result = await send(signal);
        assert.equal(result.status, state === 'failed' ? null : state);
        assert.equal(result.invalid, state === 'failed');
        await assert.rejects(() => send(signal));
        assert.equal(calls, 2);
    }
});
