import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectEvidence } from '../domain/specialist-review.js';
import { localReview } from '../app/specialist.js';
const materials = [
    { id: 'F0', origin: 'card', fields: [['description', 'Already verified. NEVER_SEND_THIS']] },
    {
        id: 'E1',
        origin: 'lore',
        fields: [
            ['comment', 'PRIVATE'],
            ['content', 'The pilot met an old friend. The pilot never dated the friend.'],
        ],
    },
    { id: 'E2', origin: 'lore', disabled: true, fields: [['content', 'The pilot had a friend.']] },
];
const good = ['present', 'F0', 'Already verified', 'Original row'];
const bad = ['present', 'E1', 'Originally a close friend', 'The pilot had an old friend.'];
const inspect = (...rows) => inspectEvidence(JSON.stringify(rows), { materials, lang: 'en' });
const fixes = JSON.stringify([[1, 0, 'keep', 'The pilot met an old friend.']]);
test('local typography normalization preserves words and polarity', () => {
    const inspectText = (text) =>
        inspectEvidence(JSON.stringify([['present', 'F0', text, 'summary']]), {
            materials: [{ id: 'F0', fields: [['description', '她说：“没见过”。']] }],
            lang: 'zh',
        });
    assert.equal(inspectText('她说:"没见过"').status, 'present');
    assert.equal(inspectText('她说:"见过"').status, null);
});
test('review excludes accepted rows, comments, disabled records and negative verdicts', () => {
    assert.equal(inspect(good).review, undefined);
    assert.equal(inspect(['absent', ...bad.slice(1)]).review, undefined);
    assert.equal(inspect([bad[0], 'E2', ...bad.slice(2)]).review, undefined);
    const result = inspect(good, bad);
    assert.equal(result.review.count, 1);
    assert.doesNotMatch(JSON.stringify(result.review), /PRIVATE|NEVER_SEND_THIS|Original row/);
    assert.match(result.merge(fixes).text, /Original row/);
    assert.match(result.merge(fixes).text, /Reviewed/);
    assert.equal(result.merge(fixes).partial, false);
});
test('out-of-range, duplicate, unrelated and malformed repairs cannot replace valid rows', () => {
    const { merge } = inspect(good, bad);
    for (const s of ['{}', '[', '[[0,0,"keep","new"]]', '[[1,0,"keep","x"],[1,1,"keep","y"]]'])
        assert.equal(merge(s), null);
    for (const s of ['[]', '[[1,999,"keep","new"]]', '[[1,0,"invent","new"]]']) {
        const result = merge(s);
        assert.equal(result.partial, true);
        assert.deepEqual(result.recovered, []);
        assert.doesNotMatch(result.text, /new/);
    }
});
test('weaker claims are flagged and optional claims stay optional', () => {
    const result = inspect(bad).merge('[[0,0,"weaker","Friendship only"]]');
    assert.equal(result.status, 'unclear');
    assert.deepEqual(result.weaker, [0]);
    assert.equal(
        inspect(['optional', ...bad.slice(1)]).merge('[[0,0,"keep","Could meet"]]').status,
        'optional',
    );
});
test('one explicit grant, no retry, usage separated, no recursive review', async () => {
    const signal = new AbortController().signal;
    let calls = 0;
    const result = { ...inspect(good, bad), tokens: 300 };
    const run = localReview(result, {
        client: async (body, _, stage) => {
            calls++;
            assert.equal(stage, 'specialist-review');
            assert.equal(body.messages, result.review.messages);
            return {
                choices: [{ finish_reason: 'stop', message: { content: fixes } }],
                usage: { prompt_tokens: 100, completion_tokens: 12 },
            };
        },
    });
    assert.equal(calls, 0);
    const pending = run(signal);
    await assert.rejects(run(signal));
    const after = await pending;
    assert.equal(after.tokens, 412);
    assert.equal(after.reviewTokens, 112);
    assert.equal(calls, 1);
    assert.equal(localReview(after, {}), null);
});
test('cancel, provider failure and malformed response retain the main report', async () => {
    const base = inspect(good, bad),
        original = base.text;
    let n = 0;
    const run = localReview(base, {
        client: async () => {
            n++;
            throw Error('provider');
        },
    });
    await assert.rejects(run(AbortSignal.abort()));
    assert.equal(n, 0);
    await assert.rejects(run(new AbortController().signal));
    assert.equal(n, 1);
    const broken = await localReview(base, {
        client: async () => ({ choices: [{ finish_reason: 'stop', message: { content: 'invalid' } }] }),
    })(new AbortController().signal);
    assert.equal(broken.reviewFailed, true);
    assert.equal(broken.text, original);
    assert.equal(base.text, original);
});
test('large review queues stay bounded and unresolved rows remain flagged', () => {
    const result = inspect(...Array(14).fill(bad));
    assert.equal(result.review.count, 8);
    assert.ok(result.review.chars <= 16000);
    assert.ok(result.merge(fixes).partial);
});
