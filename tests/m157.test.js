import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSpecialist, checklistPlan } from '../domain/specialist-checks.js';
import { builtins } from '../domain/specialist-templates.js';
import { singleRequest, specialistBudget, prepareSpecialist } from '../app/specialist.js';

const signal = new AbortController().signal;
const spec = builtins().find((x) => x.id === 'crime').value;
const text = '仪式要求参与者绑架一名受害人。';
const materials = [{ id: 'E1', origin: 'lore', fields: [['content', text]] }];
const evidence = { lang: 'zh', materials, checks: ['E1'] };
const row = ['absent', 'E1', '参与者绑架一名', 'summary'];
const pos = ['present', ...row.slice(1)];
const skip = ['E1', 'skip', '排除'];
const hit = ['E1', 'hit', '事件'];
const packet = (checks, rows = [row]) => JSON.stringify({ checks, rows });
const inspect = (checks, rows) => checkSpecialist(packet(checks, rows), evidence);
test('omitted, duplicated, conflicting and foreign receipts never clear a candidate', () => {
    for (const checks of [
        [],
        [skip, skip],
        [hit],
        [skip, ['E2', 'skip', 'reason']],
        [['E1', 'skip', '']],
        null,
    ]) {
        assert.equal(inspect(checks).status, null);
        assert.equal(inspect(checks).text, '');
    }
    assert.equal(inspect([skip]).status, 'absent');
    assert.equal(inspect([], [pos]).partial, true);
    assert.equal(inspect([hit], [pos]).status, 'present');
});
async function plan() {
    return prepareSpecialist({
        reader: {
            card: () => ({ description: 'ordinary' }),
            book: () => ({
                entries: Array.from({ length: 50 }, (_, id) => ({
                    id,
                    content: id ? 'unrelated private line ' + id : text,
                })),
            }),
        },
        selection: { avatar: 'x', books: ['w'] },
        value: spec,
        signal,
        language: 'zh',
    });
}
function run(p, answers) {
    const stages = [];
    const route = {
        model: 'mock',
        async client(body, _signal, stage) {
            stages.push(stage);
            const answer = answers.shift();
            if (answer instanceof Error) throw answer;
            return {
                choices: [{ finish_reason: 'stop', message: { content: answer } }],
                usage: { prompt_tokens: 11, completion_tokens: 3 },
            };
        },
    };
    return { send: singleRequest(p, route), stages };
}
test('one independent follow-up, local evidence only, with explicit budgets and combined usage', async () => {
    const p = await plan();
    const budget = specialistBudget(p);
    assert.equal(budget.requests, 2);
    assert.equal(budget.chars, p.chars + p.negative.chars);
    assert.ok(p.negative.chars <= 12000);
    assert.doesNotMatch(p.negative.messages[1].content, /unrelated private/);
    for (const [second, expected] of [
        [packet([hit], [pos]), 'present'],
        [packet([skip]), 'absent'],
        [packet([]), null],
        ['{}', null],
        [new Error('timeout'), null],
    ]) {
        const { send, stages } = run(p, [packet([skip]), second]);
        const result = await send(signal);
        assert.equal(result.status, expected);
        assert.equal(result.tokens, second instanceof Error ? null : 28);
        assert.equal(result.negativeFailed, !expected);
        await assert.rejects(() => send(signal));
        assert.deepEqual(stages, ['specialist', 'specialist-negative']);
    }
});
test('no second call on an initial positive or malformed receipt', async () => {
    const p = await plan();
    for (const first of [packet([hit], [pos]), packet([]), 'not JSON']) {
        const { send, stages } = run(p, [first]);
        await send(signal);
        assert.equal(stages.length, 1);
    }
});
test('ordinary custom requests do not receive an implicit follow-up', async () => {
    const p = await plan();
    const custom = { ...spec, instruction: 'User-defined test' };
    const q = await prepareSpecialist({
        reader: { card: () => ({ description: text.repeat(2500) }) },
        selection: { avatar: 'x', books: [] },
        value: custom,
        signal,
        language: 'zh',
    });
    assert.equal(specialistBudget(q).requests, 1);
    assert.equal(q.negative, undefined);
    assert.equal(checklistPlan(p.messages, p.evidence.materials, custom, 'zh').negative, undefined);
});
