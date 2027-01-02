import { modelHost } from '../adapters/model.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { scan } from '../app/scan.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { activeRules, createProfile } from '../domain/profiles.js';
import { RequestError } from '../domain/request-error.js';
import { recovery } from '../app/recovery.js';
import { budget } from '../app/runner.js';
import { headline } from '../ui/report-model.js';
import { reportCopy } from '../ui/report-copy.js';

const rules = [activeRules(createProfile('test', 1))[0]];
const signal = new AbortController().signal;
const make = (n) =>
    scan(
        {
            card: () => ({
                description: 'A traveler arrives.',
                character_book: {
                    entries: Array.from({ length: n }, (_, id) => ({
                        id,
                        keys: ['entry' + id],
                        content: 'Location ' + id + '.',
                    })),
                },
            }),
        },
        { avatar: 'test', books: [], embedded: true, indexed: true, mode: 'focused' },
        rules,
        signal,
    );
const large = await make(500);
function reply(data, finish_reason = 'stop') {
    return {
        usage: { prompt_tokens: 30, completion_tokens: 10 },
        choices: [
            { finish_reason, message: { content: typeof data === 'string' ? data : JSON.stringify(data) } },
        ],
    };
}
function receipt({ targets, materials, rules }) {
    const rows = targets.map((id) => [id, 'read', materials.find((m) => m.id === id).fields[0][1][0][0], []]);
    return { rows, hits: [], clear: rules.map((r) => r.id) };
}
async function run(answer, mode = 'focused', report = large, options = {}) {
    const plan = analysisPlan(report, mode);
    const sent = [];
    const route = {
        model: 'mock',
        client: async (body, _, stage) => {
            const payload = JSON.parse(body.messages[1].content);
            sent.push({ stage, targets: payload.targets });
            return answer(payload, sent.length, stage);
        },
    };
    const r = await analyze({ report, rules, plan, route, signal, ...options });
    assert.equal(sent.length, r.usage.calls);
    assert.ok(r.usage.calls <= plan.requests && r.usage.chars <= plan.chars && r.usage.output <= plan.output);
    if (!r.complete) assert.notEqual(headline(r, false)[1], 'clear');
    return { r, sent };
}

for (const [name, answer, expected] of [
    ['refusal', () => reply('', 'content_filter'), 1],
    ['nested refusal', () => ({ choices: [{ finish_reason: 'stop', message: { refusal: 'secret' } }] }), 1],
    [
        'authentication',
        () => {
            throw RequestError.http(401);
        },
        1,
    ],
    [
        'quota',
        () => {
            throw RequestError.provider({ quota_error: true, error: { message: 'secret' } });
        },
        1,
    ],
    [
        'long rate limit',
        () => {
            throw RequestError.http(429, '30');
        },
        1,
    ],
    ['broken JSON', () => reply('{'), 2],
    ['truncated', () => reply('{}', 'length'), 2],
    ['empty rows', (p) => reply({ ...receipt(p), rows: [] }), 2],
    ['empty', () => reply(''), 2],
    ['missing envelope', () => ({}), 2],
    [
        'continuous outage',
        () => {
            throw RequestError.http(503);
        },
        3,
    ],
]) {
    test('501 targets bound calls on ' + name, async () => {
        const { r, sent } = await run(answer);
        assert.equal(sent.length, expected);
        assert.ok(sent.every((x) => x.stage === 'overview'));
        assert.equal(r.complete, false);
        assert.equal(r.coverage.remaining.length, 501);
        assert.doesNotMatch(r.errors.join(), /secret/);
        for (const e of r.errors) assert.doesNotMatch(reportCopy('en').notice(e), /[一-龥]/);
    });
}

test('bad initial JSON recovers the global receipt in one retry', async () => {
    const { r, sent } = await run((p, n) => (n === 1 ? reply('{') : reply(receipt(p))));
    assert.equal(r.complete, true);
    assert.equal(r.reviewed, 501);
    assert.deepEqual(
        sent.map((x) => x.stage),
        ['overview', 'overview'],
    );
    assert.equal(r.usage.outputTokens, 20);
    assert.equal(r.usage.retries, 1);
});
test('a temporary outage retries only the last missing row', async () => {
    const { r, sent } = await run((p, n) => {
        if (n === 2) throw RequestError.http(503);
        const data = receipt(p);
        if (n === 1) data.rows.pop();
        return reply(data);
    });
    assert.equal(r.complete, true);
    assert.equal(r.coverage.initial, 500);
    assert.deepEqual(
        sent.map((x) => x.targets.length),
        [501, 1, 1],
    );
    assert.deepEqual(sent[1], sent[2]);
    assert.equal(r.usage.missing, 1);
});
test('stalled fills stop subsequent requests including global repairs and retain verified hits', async () => {
    const { r, sent } = await run((p, n) => {
        if (n > 1) return reply({ rows: [] });
        const data = receipt(p);
        data.rows = data.rows.slice(0, 401);
        data.rows[0][3].push([rules[0].id, 'confirmed', '', 'other']);
        data.clear = [];
        return reply(data);
    });
    assert.equal(sent.length, 3);
    assert.equal(r.reviewed, 401);
    assert.equal(r.findings.length, 1);
    assert.equal(r.complete, false);
    assert.match(r.errors.join(), /连续两次/);
});
test('refusal after the overview stops both row and label repairs', async () => {
    const { r, sent } = await run((p, n) => {
        if (n > 1) return reply('', 'content_filter');
        const data = receipt(p);
        data.rows.pop();
        data.clear = [];
        return reply(data);
    });
    assert.equal(sent.length, 2);
    assert.equal(r.reviewed, 500);
    assert.equal(r.complete, false);
});
test('quick scan only retries when the same sample fits the second slot', async () => {
    const { r, sent } = await run(
        (p, n) => {
            if (n === 1) throw new TypeError('Failed to fetch');
            return reply({ checked: p.materials.map((x) => x.id), hits: [] });
        },
        'avoid',
        await make(1),
    );
    assert.equal(sent.length, 2);
    assert.equal(r.complete, true);
    assert.equal(r.usage.missing, 1);
});
test('single submission surfaces status without retrying', async () => {
    const { r, sent } = await run(() => {
        throw RequestError.http(502);
    }, 'oneshot');
    assert.equal(sent.length, 1);
    assert.match(r.errors.join(), /502/);
    assert.equal(r.complete, false);
});
test('cancelling during backoff prevents a late retry', async () => {
    const controller = new AbortController();
    let calls = 0;
    await assert.rejects(
        run(
            () => {
                calls++;
                throw RequestError.http(503);
            },
            'focused',
            large,
            {
                signal: controller.signal,
                progress: (stage) => {
                    if (stage === 'retry') controller.abort();
                },
            },
        ),
        { name: 'AbortError' },
    );
    assert.equal(calls, 1);
});
test('retry-after, cap and cumulative input are respected before sleeping', async () => {
    const plan = { requests: 3, chars: 6, output: 30 };
    const meter = budget(plan),
        delays = [];
    const session = recovery({
        route: {
            client: async () => {
                throw RequestError.http(429, '2');
            },
        },
        signal,
        timeout: 5000,
        progress: () => {},
        meter,
        plan,
        retries: 2,
        wait: async (ms) => delays.push(ms),
    });
    await assert.rejects(session.send('overview', { messages: [{ content: 'abc' }], max_tokens: 10 }), /429/);
    assert.deepEqual(delays, [2000]);
    assert.equal(meter.usage.calls, 2);
    assert.equal(meter.usage.missing, 2);
});

test('a temporary failure repeated after recovery cannot reset the retry allowance', async () => {
    const { r, sent } = await run((p, n) => {
        if (n % 2 === 1) throw RequestError.http(502);
        const data = receipt(p);
        if (n === 2) data.rows.splice(-14);
        return reply(data);
    });
    assert.equal(sent.length, 5);
    assert.equal(r.usage.retries, 2);
    assert.equal(r.reviewed, 493);
    assert.equal(r.complete, false);
});
test('errors sent through a successful HTTP relay are classified without leaking content', () => {
    for (const [code, status] of [
        ['invalid_api_key', 401],
        ['model_not_found', 404],
        ['rate_limit_exceeded', 429],
    ]) {
        const error = RequestError.provider({ error: { code, message: 'not-for-display' } });
        assert.equal(error.status, status);
        assert.equal(error.retryable, status === 429);
        assert.doesNotMatch(error.message, /not-for-display/);
    }
    assert.equal(RequestError.http(503, new Date(Date.now() + 30000).toUTCString()).retryable, false);
    assert.equal(RequestError.provider({ error: { type: 'insufficient_quota' } }).retryable, false);
});

for (const [status, payload, count] of [
    [429, { error: { type: 'insufficient_quota' } }, 1],
    [200, { quota_error: true, error: true }, 1],
    [200, { error: { code: 'rate_limit_exceeded' } }, 3],
    [200, { error: true }, 1],
    [200, { responseContent: { promptFeedback: { blockReason: 'SAFETY' } } }, 1],
]) {
    test('relay HTTP ' + status + ' ' + JSON.stringify(payload), async () => {
        const ctx = {
            extensionSettings: {},
            mainApi: 'openai',
            chatCompletionSettings: { chat_completion_source: 'makersuite' },
            getChatCompletionModel: () => 'mock',
            getRequestHeaders: () => ({}),
        };
        let calls = 0;
        const relay = modelHost(
            () => ctx,
            async () => [],
            async () => {
                calls++;
                return Response.json(payload, { status });
            },
        );
        const route = await relay.resolve('current');
        const r = await analyze({
            report: large,
            rules,
            signal,
            route,
            plan: analysisPlan(large, 'focused'),
        });
        assert.equal(calls, count);
        assert.equal(r.complete, false);
    });
}
test('no output capacity for another attempt means no retry or wait', async () => {
    const plan = { requests: 3, chars: 100, output: 10 };
    const meter = budget(plan);
    const session = recovery({
        route: {
            client: async () => {
                throw RequestError.http(503);
            },
        },
        signal,
        timeout: 1000,
        progress: () => {},
        meter,
        plan,
        retries: 2,
        wait: () => assert.fail('no budget'),
    });
    await assert.rejects(session.send('overview', { messages: [{ content: 'abc' }], max_tokens: 10 }), /503/);
    assert.equal(meter.usage.calls, 1);
});
test('a timed-out fill preserves prior rows and does not duplicate the submission', async () => {
    const keepAlive = setInterval(() => {}, 500);
    try {
        const { r, sent } = await run(
            (p, n) => {
                if (n > 1) return new Promise(() => {});
                const data = receipt(p);
                data.rows.pop();
                return reply(data);
            },
            'focused',
            large,
            { timeout: 10 },
        );
        assert.equal(sent.length, 2);
        assert.equal(r.reviewed, 500);
        assert.equal(r.complete, false);
        assert.match(r.errors.join(), /超时/);
    } finally {
        clearInterval(keepAlive);
    }
});
