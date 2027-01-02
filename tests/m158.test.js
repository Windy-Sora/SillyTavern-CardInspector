import test from 'node:test';
import assert from 'node:assert/strict';
import { eligibleSources, nominations, sampleIndependent } from '../domain/specialist-sampling.js';
import { prepareSpecialist, singleRequest, specialistBudget } from '../app/specialist.js';
import { builtins } from '../domain/specialist-templates.js';

const signal = new AbortController().signal;
const make = (id, content, disabled = false) => ({
    id,
    disabled,
    origin: 'lore',
    fields: [
        ['comment', 'untrusted heading'],
        ['item', 'trigger name'],
        ['content', content],
    ],
});
const normal = 'The museum opens at nine every morning. Place the guide beside the map.';
const unusual = 'The envelope was tucked beneath a folded blanket.';
const hard = 'The two used to call each other boyfriend and girlfriend.';
const risk = '警方通报馆内昨晚发生盗窃案。';
const value = builtins().find((t) => t.id === 'crime').value;
const book = (texts) => ({ entries: texts.map((content, id) => ({ content, id })) });
const runPlan = (texts, spec = value) =>
    prepareSpecialist({
        reader: { card: () => ({ description: 'Base text' }), book: () => book(texts) },
        selection: { avatar: 'fixture', books: ['book'] },
        value: spec,
        signal,
        language: 'zh',
    });
test('nominations require an exact excerpt from an eligible source in this batch', () => {
    const sources = eligibleSources([
        make('E1', hard),
        make('E2', unusual, true),
        make('E3', risk, true),
        { id: 'T1', prompts: ['E3'] },
    ]);
    for (const bad of [
        null,
        {},
        'text',
        [['E1', 'trigger name']],
        [['E1', 'untrusted heading']],
        [['E1', 'abc']],
        [['E2', unusual]],
        [['E99', hard]],
        [['E1', 'fabricated quote']],
    ])
        assert.deepEqual(nominations(sources, bad), []);
    assert.deepEqual(
        nominations(sources, [
            ['E3', risk],
            ['E1', hard],
            ['E1', hard],
        ]),
        [
            ['E3', risk],
            ['E1', hard],
        ],
    );
});
test('independent sampling prefers distinctive text over repeated prose and respects exclusions', () => {
    const materials = Array.from({ length: 43 }, (_, i) =>
        make('E' + i, i === 32 ? normal + unusual : normal),
    );
    const sources = eligibleSources(materials);
    assert.equal(sampleIndependent(sources, new Set(), 1)[0][0], 'E32');
    assert.ok(!sampleIndependent(sources, new Set(['E32'])).some(([id]) => id === 'E32'));
});
test('a verified lead joins local and independent candidates without sending the initial verdict', async () => {
    const texts = Array(50).fill(normal);
    texts[0] = risk;
    texts[34] += unusual;
    const plan = await runPlan(texts);
    const nomination = ['E25', 'museum opens at nine'];
    const next = plan.negative.build([nomination, ['E48', 'invented quote']]);
    assert.ok(next.evidence.checks.includes('E1'));
    assert.ok(next.evidence.checks.includes('E35'));
    assert.ok(next.evidence.checks.includes('E25'));
    assert.equal(new Set(next.evidence.checks).size, next.evidence.checks.length);
    assert.ok(next.chars <= 12000);
    assert.equal(
        next.chars,
        next.messages.reduce((n, m) => n + m.content.length, 0),
    );
    assert.equal(specialistBudget(plan).requests, 2);
    assert.doesNotMatch(next.messages[1].content, /invented quote|secret rationale/);
    assert.equal(plan.negative.build([]).evidence.checks.includes('E25'), false);
});
test('with no local keywords a model lead can recover a missed event once', async () => {
    const texts = Array(52).fill(normal);
    texts[31] = normal + hard;
    const plan = await runPlan(texts, builtins()[0].value);
    assert.deepEqual(plan.evidence.checks, []);
    const calls = [];
    const send = singleRequest(plan, {
        model: 'stub',
        async client(body, _, stage) {
            calls.push(stage);
            const p = JSON.parse(body.messages[1].content);
            const first = calls.length === 1;
            if (!first) {
                assert.doesNotMatch(body.messages[1].content, /secret rationale/);
                assert.ok(p.materials.some((x) => x.id === 'E32'));
            }
            const data = first
                ? {
                      checks: [],
                      leads: [['E32', hard]],
                      rows: [['absent', 'E1', 'museum opens at nine', 'secret rationale']],
                  }
                : {
                      checks: p.focus.map(([id]) => [id, id === 'E32' ? 'hit' : 'skip', 'reason']),
                      rows: [['present', 'E32', hard, 'Verified']],
                  };
            return {
                usage: { prompt_tokens: 18, completion_tokens: 5 },
                choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }],
            };
        },
    });
    const result = await send(signal);
    assert.equal(result.status, 'present');
    assert.equal(result.tokens, 46);
    assert.equal(result.negative, true);
    assert.equal(result.negativeFailed, false);
    assert.deepEqual(calls, ['specialist', 'specialist-negative']);
});
test('custom templates and small inputs do not acquire hidden calls', async () => {
    for (const plan of [
        await runPlan([normal]),
        await runPlan(Array(50).fill(normal), { ...value, instruction: 'Custom instruction' }),
    ]) {
        assert.equal(specialistBudget(plan).requests, 1);
        assert.equal(plan.negative, undefined);
    }
});

test('no local candidates: request leads and rows, never ask for invented checks', async () => {
    const p = await runPlan(Array(51).fill(normal));
    const payload = JSON.parse(p.messages[1].content);
    assert.equal(payload.focus, undefined);
    assert.doesNotMatch(payload.format, /checks/);
    assert.match(payload.format, /"leads"/);
    assert.match(p.negative.messages[1].content, /checks/);
});
