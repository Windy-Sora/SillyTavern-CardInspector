import { test } from 'node:test';
import assert from 'node:assert/strict';
import { specialistGroups } from '../app/specialist-segments.js';
import { runBatches } from '../app/specialist-batches.js';
import { builtins } from '../domain/specialist-templates.js';
import { verifyEvidence } from '../domain/specialist-evidence.js';
import { CapacityError } from '../app/capacity.js';
import { focusPlan } from '../domain/specialist-focus.js';
test('the injury boundary is scoped to the negative review for gore', () => {
    const messages = [{ content: '' }, { content: '{}' }];
    const materials = Array.from({ length: 40 }, (_, i) => ({
        id: 'E' + i,
        fields: [['content', '附近居民谈及旧闻']],
    }));
    for (const { id, value } of builtins()) {
        const p = focusPlan(messages, materials, value, 3600);
        assert.equal(p.checklist.guide.includes('致死方式'), id === 'gore');
    }
});
const spec = builtins()[0].value;
const signal = new AbortController().signal;
const plan = { spec, batches: [1, 2, 3].map((n) => ({ n, chars: 50 })) };
const clean = { status: 'absent', text: 'clean', tokens: 10 };
test('segments preserve exact original text, flags, ids and task links', () => {
    const text = 'abc😀。\n"'.repeat(500);
    const book = { id: 'E10', disabled: true, fields: [['content', text]] };
    const task = { id: 'T1', prompts: ['E10'] };
    const units = [
        { id: 'E10', links: [] },
        { id: 'T1', links: ['E10'] },
    ];
    const packets = specialistGroups(units, [book, task], 800);
    assert.ok(packets.length > 1);
    assert.equal(packets.map(([m]) => m.fields[0][1]).join(''), text);
    for (const [i, packet] of packets.entries()) {
        const [m, link] = packet;
        assert.equal(m.segment, i + 1);
        assert.equal(m.id, 'E10');
        assert.equal(link, task);
        assert.equal(m.disabled, true);
        assert.ok(m.fields[0][1].isWellFormed());
        assert.ok(JSON.stringify(packet).length <= 800);
    }
    assert.throws(
        () => specialistGroups(units, [{ ...book, fields: [['content', text.repeat(10)]] }, task], 800),
        CapacityError,
    );
});
test('one failed batch does not stop siblings or produce an all-clear', async () => {
    const calls = [];
    const result = await runBatches(
        plan,
        signal,
        () => {},
        async (b) => {
            calls.push(b.n);
            if (calls.length === 2) throw Object.assign(Error('length'), { tokens: 6 });
            return clean;
        },
    );
    assert.deepEqual(calls, [1, 2, 3]);
    assert.equal(result.completed, 2);
    assert.equal(result.status, null);
    assert.equal(result.tokens, 26);
    const recovered = await result.actions[0].run(signal);
    assert.deepEqual(calls, [1, 2, 3, 2]);
    assert.equal(recovered.status, 'absent');
    assert.equal(recovered.tokens, 36);
    assert.equal(recovered.partial, false);
});
test('local repair replaces only the matching slot and preserves positive siblings', async () => {
    const first = await runBatches(
        plan,
        signal,
        () => {},
        async (b) =>
            b.n === 2
                ? { ...clean, status: null, partial: true, review: { chars: 6 } }
                : { ...clean, text: 'verified', status: 'present' },
        async () => ({ ...clean, tokens: 11 }),
    );
    assert.equal(first.actions.length, 1);
    assert.equal(first.actions[0].local, true);
    const repaired = await first.actions[0].run(signal);
    assert.equal(repaired.tokens, 31);
    assert.equal(repaired.status, 'present');
    assert.equal(repaired.text.match(/verified/g).length, 2);
    assert.equal(repaired.actions.length, 0);
});
test('cancel and fatal errors never fan out to later requests', async () => {
    let calls = 0;
    const abort = new AbortController();
    await assert.rejects(
        runBatches(
            plan,
            abort.signal,
            () => {},
            async () => {
                calls++;
                abort.abort();
                throw Error();
            },
        ),
    );
    assert.equal(calls, 1);
    await assert.rejects(
        runBatches(
            plan,
            signal,
            () => {},
            async () => {
                calls++;
                throw Object.assign(Error(), { status: 401 });
            },
        ),
    );
    assert.equal(calls, 2);
});
test('invalid citations cannot erase a verified optional event or manufacture a clean verdict', () => {
    const src = [{ id: 'E0', fields: [['content', 'one possible ending']] }];
    const check = (state) =>
        verifyEvidence(
            JSON.stringify([
                [state, 'E0', 'possible ending', 'event'],
                ['present', 'E0', 'not in text', 'fake'],
            ]),
            src,
            'en',
        );
    assert.equal(check('optional').status, 'optional');
    assert.ok(check('optional').partial);
    assert.equal(check('absent').status, null);
});
