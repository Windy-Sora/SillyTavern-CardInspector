import { modelHost } from '../adapters/model.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { scan } from '../app/scan.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { activeRules, createProfile } from '../domain/profiles.js';
import { RequestError } from '../domain/request-error.js';
import { headline } from '../ui/report-model.js';

const signal = new AbortController().signal;
const rules = [
    { ...activeRules(createProfile('large', 1))[0], id: 'custom-test', severity: 'block', hints: ['教室'] },
];
const make = async (n) =>
    scan(
        {
            card: () => ({
                description: '校园',
                character_book: {
                    entries: Array.from({ length: n }, (_, id) => ({
                        id,
                        keys: ['教室'],
                        content: '教室里的故事。'.repeat(24) + id,
                    })),
                },
            }),
        },
        { avatar: 'test', books: [], embedded: true, indexed: true, mode: 'avoid' },
        rules,
        signal,
    );
const large = await make(500);
const reply = (content, finish_reason = 'stop') => ({
    choices: [
        {
            finish_reason,
            message: { content: typeof content === 'string' ? content : JSON.stringify(content) },
        },
    ],
});
const claim = (ref, state = 'confirmed') => ({ refs: [ref], state, rule: rules[0].id, scope: 'other' });
const clean = ({ ids }) => reply({ checked: ids, hits: [] });
function incomplete(result) {
    assert.equal(result.complete, false);
    assert.ok(result.errors.length);
    for (const level of ['relaxed', 'standard', 'strict']) {
        const [title, tone] = headline(result, false, level);
        assert.match(title, /未完成/);
        assert.notEqual(tone, 'clear');
    }
}
async function inspect(callback, report = large, options = {}) {
    const calls = [];
    const route = {
        model: 'offline',
        client: async (body, _, stage) => {
            const { materials } = JSON.parse(body.messages[1].content);
            const entries = materials.filter((m) => m.id.startsWith('E'));
            const ids = materials.map((m) => m.id);
            const ref = entries[0]?.fields.find(([name]) => name === 'content')?.[1][0][0];
            calls.push({
                stage,
                ids,
                size: body.messages.reduce((n, m) => n + m.content.length, 0),
                output: body.max_tokens,
            });
            return callback({ stage, ids, ref, materials });
        },
    };
    const result = await analyze({
        report,
        rules,
        signal,
        route,
        plan: analysisPlan(report, 'avoid'),
        ...options,
    });
    assert.ok(calls.length > 0 && calls.length <= 2);
    assert.ok(calls[0].size <= 20000 && calls[0].output === 4096);
    if (calls[1]) {
        assert.ok(calls[1].size <= 5000 && calls[1].output === 2048);
        assert.ok(calls[1].ids.every((id) => calls[0].ids.includes(id)));
    }
    return { result, calls };
}

for (const [label, send, expected] of [
    [
        'network',
        () => {
            throw Error('do-not-expose');
        },
        /网络/,
    ],
    ['timeout', () => new Promise(() => {}), /超时/],
    [
        'HTTP',
        () => {
            throw RequestError.http(429);
        },
        /429/,
    ],
    ['refusal', () => ({ choices: [{ message: { refusal: 'do-not-expose' } }] }), /拒绝/],
    ['filter', () => reply('', 'content_filter'), /过滤/],
    ['cutoff', () => reply('{', 'length'), /截断/],
    ['empty', () => reply(''), /正文/],
    ['malformed', () => reply('do-not-expose'), /JSON/],
    ['missing hits', ({ ids }) => reply({ checked: ids }), /命中列表/],
    ['unread', () => reply({ checked: [], hits: [] }), /回执/],
    ['missing checked', () => reply({ hits: [] }), /编号/],
    ['duplicate', ({ ids }) => reply({ checked: [...ids, ids[0]], hits: [] }), /重复/],
    ['foreign', ({ ids }) => reply({ checked: [...ids.slice(1), 'F9999999'], hits: [] }), /编号/],
    ['invalid claim', ({ ids }) => reply({ checked: ids, hits: [claim(99999999)] }), /引用/],
]) {
    test('large sample fails closed on ' + label, async () => {
        const { result, calls } = await inspect(send, large, label === 'timeout' ? { timeout: 5 } : {});
        incomplete(result);
        assert.match(result.errors.join(), expected);
        assert.doesNotMatch(JSON.stringify(result), /do-not-expose/);
        assert.equal(calls.length, 1);
    });
}

test('mixed evidence retains only validated claims and marks incomplete', async () => {
    const { result } = await inspect(({ ref, ids }) =>
        reply({ checked: ids, hits: [claim(ref), claim(999999999)] }),
    );
    incomplete(result);
    assert.equal(result.findings.length, 1);
    assert.match(headline(result)[0], /已发现雷点/);
});
test('targeted retry restores the missing receipt without expanding the sample', async () => {
    const { result, calls } = await inspect((input) =>
        input.stage === 'probe' ? reply({ checked: input.ids.slice(0, -1), hits: [] }) : clean(input),
    );
    assert.deepEqual(calls[1].ids, calls[0].ids.slice(-1));
    assert.equal(calls[1].stage, 'repair');
    assert.equal(result.decision.receipt.received, calls[0].ids.length);
    assert.deepEqual(result.errors, []);
    assert.equal(headline(result)[0], '抽查未发现雷点');
});
test('missing receipts and failed repair retain a verified optional branch', async () => {
    const { result, calls } = await inspect(({ stage, ref, ids }) => {
        if (stage === 'repair') throw RequestError.http(503);
        return reply({ checked: ids.slice(0, -1), hits: [claim(ref, 'optional')] });
    });
    incomplete(result);
    assert.match(result.errors.join(), /503/);
    assert.equal(result.findings[0].state, 'optional');
    assert.equal(result.decision.receipt.received, calls[0].ids.length - 1);
});
test('repair cannot cite a passage only present in the first request', async () => {
    let foreign;
    const { result, calls } = await inspect(({ stage, ref, ids }) => {
        if (stage === 'probe') {
            foreign = ref;
            return reply({ checked: ids.slice(0, -1), hits: [] });
        }
        return reply({ checked: ids, hits: [claim(foreign)] });
    });
    incomplete(result);
    assert.equal(calls.length, 2);
    assert.equal(result.findings.length, 0);
});
test('partial reference repair is never allowed to erase an invalid hit', async () => {
    const { result, calls } = await inspect((input) =>
        input.stage === 'probe'
            ? reply({ checked: input.ids, hits: [{ ...claim(input.ref), refs: [input.ref, 9999999] }] })
            : clean(input),
    );
    incomplete(result);
    assert.equal(calls.length, 2);
});
test('failed semantic review cannot appear clear even in relaxed mode', async () => {
    const { result, calls } = await inspect(({ stage, ids, ref }) =>
        stage === 'probe' ? reply({ checked: ids, hits: [claim(ref, 'pending')] }) : reply('invalid'),
    );
    incomplete(result);
    assert.equal(calls[1].stage, 'review');
    assert.equal(result.findings[0].state, 'pending');
});
test('retry recovers short malformed responses only with a complete fresh receipt', async () => {
    const small = await make(2);
    const { result, calls } = await inspect(
        (input) => (input.stage === 'probe' ? reply('{') : clean(input)),
        small,
    );
    assert.deepEqual(calls[1].ids, calls[0].ids);
    assert.ok(result.complete);
    const again = await inspect(() => reply('{'), small);
    incomplete(again.result);
    assert.equal(again.calls.length, 2);
});
test('fenced JSON needs no second call and cancellation is propagated', async () => {
    const { result, calls } = await inspect(({ ids }) =>
        reply('\x60\x60\x60json\n' + JSON.stringify({ checked: ids, hits: [] }) + '\n\x60\x60\x60'),
    );
    assert.deepEqual(result.errors, []);
    assert.equal(calls.length, 1);
    const controller = new AbortController();
    await assert.rejects(
        inspect(
            () => {
                controller.abort();
                return reply('');
            },
            large,
            { signal: controller.signal },
        ),
        { name: 'AbortError' },
    );
});
test('SillyTavern relay preserves HTTP and nested provider stop reasons without exposing response bodies', async () => {
    const context = {
        extensionSettings: {},
        mainApi: 'openai',
        chatCompletionSettings: { chat_completion_source: 'makersuite' },
        getChatCompletionModel: () => 'test',
        getRequestHeaders: () => ({}),
    };
    for (const [status, finishReason, pattern] of [
        [401, null, /401/],
        [403, null, /403/],
        [429, null, /429/],
        [200, 'MAX_TOKENS', /截断/],
        [200, 'SAFETY', /过滤/],
    ]) {
        const host = modelHost(
            () => context,
            async () => [],
            async (_, options) => {
                if (status !== 200) return new Response('do-not-expose', { status });
                const items = JSON.parse(JSON.parse(options.body).messages[1].content).materials;
                const response = clean({ ids: items.map((m) => m.id) });
                return Response.json({
                    ...response,
                    responseContent: { parts: [], candidates: [{ finishReason }] },
                });
            },
        );
        const route = await host.resolve('current');
        const result = await analyze({
            report: large,
            plan: analysisPlan(large, 'avoid'),
            rules,
            signal,
            route,
        });
        incomplete(result);
        assert.match(result.errors.join(), pattern);
        assert.doesNotMatch(result.errors.join(), /do-not-expose/);
    }
});
test('a cut-off reply may contribute evidence but cannot confirm coverage', async () => {
    const { result } = await inspect(({ ids, ref }) => reply({ checked: ids, hits: [claim(ref)] }, 'length'));
    incomplete(result);
    assert.equal(result.decision.receipt.received, 0);
    assert.equal(result.findings.length, 1);
});
test('missing items over the repair budget are not re-sampled or marked clear', async () => {
    const { result, calls } = await inspect(({ ids }) => reply({ checked: ids.slice(0, 1), hits: [] }));
    assert.equal(calls.length, 1);
    incomplete(result);
});
