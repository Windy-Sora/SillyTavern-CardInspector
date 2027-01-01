import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scan } from '../app/scan.js';
import { reviewer, planReview } from '../app/review.js';
import { activeRules, createProfile } from '../domain/profiles.js';
import { deepSeek } from '../adapters/deepseek.js';
import { probes } from './probes.js';

const signal = () => new AbortController().signal;
const rules = activeRules(createProfile('probe', 2));
const evidence = {
    id: 0,
    rule: 'breach',
    quote: '她拒绝出轨',
    actor: '她',
    target: '未知',
    time: 'current',
    kind: 'denied',
    reason: '拒绝',
};
const answer = (findings = []) => ({
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ complete: true, findings }) } }],
});
async function local(description = '她拒绝出轨', list = rules) {
    return scan({ card: () => ({ description }) }, { avatar: 'hidden-file.png', books: [] }, list, signal());
}
const plan = async (options = {}, text) => planReview(await local(text), rules, options);

test('English token boundaries suppress Contre-jour, keep mixed Chinese and ASCII', async () => {
    assert.equal((await local('Contre-jour 与 NTR剧情')).hits.length, 1);
});

test('all probe states preserve quotes, duplicate evidence resolves to one location', async () => {
    const data = { alternate_greetings: probes.map((x) => x[1]) };
    const report = await scan({ card: () => data }, { avatar: 'a', books: [] }, rules, signal());
    const kinds = [
        'fact',
        'fact',
        'denied',
        'victim',
        'other',
        'denied',
        'optional',
        'forced',
        'rumor',
        'other',
        'denied',
        'other',
    ];
    const findings = probes.map(([, quote], id) => ({
        ...evidence,
        id,
        quote,
        actor: '乔宁',
        kind: kinds[id],
    }));
    const result = await reviewer(() => answer([...findings, findings[0]]))(
        planReview(report, rules),
        signal(),
    );
    assert.deepEqual(result.hits.map((h) => h.state).sort(), probes.map((p) => p[0]).sort());
    for (const hit of result.hits) {
        const i = Number(hit.fragment.path.split('/').pop());
        assert.equal(hit.state, probes[i][0]);
        assert.equal(hit.fragment.text.slice(hit.start, hit.end), probes[i][1]);
    }
});

test('invalid, ambiguous and forged evidence never suppress local leads', async () => {
    for (const patch of [
        { quote: '不存在' },
        { id: 2 },
        { rule: 'invented' },
        { kind: 'toString' },
        { quote: '出轨' },
    ]) {
        const result = await reviewer(() => answer([{ ...evidence, ...patch }]))(
            await plan({}, '她拒绝出轨，也不会出轨'),
            signal(),
        );
        assert.ok(result.gaps.length);
        assert.deepEqual(
            result.hits.map((h) => h.state),
            ['pending', 'pending'],
        );
    }
});

test('conflicting verdicts, unclear actor and disabled evidence require review', async () => {
    const fact = { ...evidence, kind: 'fact' };
    for (const findings of [[fact, evidence], [{ ...fact, actor: '其他人' }]]) {
        const result = await reviewer(() => answer(findings))(await plan(), signal());
        assert.equal(result.hits[0].state, 'pending');
    }
    const p = await plan();
    p.batches[0].parts[0].fragment.disabled = true;
    assert.equal((await reviewer(() => answer([fact]))(p, signal())).hits[0].state, 'pending');
});

test('explicit refusal, incomplete JSON, truncation and timeout all leave coverage gaps', async () => {
    for (const client of [
        () => ({ choices: [{ finish_reason: 'stop', message: { refusal: true } }] }),
        () => ({ choices: [{ finish_reason: 'length', message: { content: '{}' } }] }),
        () => ({ choices: [{ finish_reason: 'stop', message: { content: 'not JSON' } }] }),
        () => ({ choices: [{ finish_reason: 'stop', message: { content: '{"complete":false}' } }] }),
        () => new Promise(() => {}),
        () => {
            throw Error('private text');
        },
    ]) {
        const r = await reviewer(client)(await plan({ timeout: 20 }), signal());
        assert.equal(r.semantic.reviewed, 0);
        assert.equal(r.hits[0].state, 'pending');
        assert.ok(r.gaps.length);
        assert.doesNotMatch(r.gaps.join(), /private text/);
    }
});

test('cancel and supersession ignore late non-cooperative responses', async () => {
    const p = await plan();
    let finish;
    const review = reviewer(() =>
        finish
            ? answer([])
            : new Promise((resolve) => {
                  finish = resolve;
              }),
    );
    const stale = review(p, signal());
    const current = review(p, signal());
    await assert.rejects(stale, { name: 'AbortError' });
    finish(answer([evidence]));
    assert.equal((await current).hits[0].state, 'pending');
    assert.equal((await review(p, signal())).hits[0].state, 'pending');
    const ctrl = new AbortController();
    const running = reviewer(() => new Promise(() => {}))(p, ctrl.signal);
    ctrl.abort();
    await assert.rejects(running, { name: 'AbortError' });
});

test('cache rebinds severity, invalidates rule definitions and does not cache failures', async () => {
    let calls = 0;
    const review = reviewer(() => {
        if (++calls === 1) throw Error();
        return answer([evidence]);
    });
    const run = async (list) => review(planReview(await local(undefined, list), list), signal());
    await run(rules);
    await run(rules);
    const other = rules.map((r) => ({ ...r, severity: 'info' }));
    const hit = await run(other);
    assert.equal(hit.semantic.cached, 1);
    assert.equal(hit.hits[0].rule.severity, 'info');
    other[0].definition = '新范围';
    await run(other);
    assert.equal(calls, 3);
});

test('budget caps, overlap offsets and bounded concurrency', async () => {
    const text = 'x'.repeat(27999) + '她拒绝出轨' + 'y'.repeat(10000);
    const limited = await plan({ requests: 1 }, text);
    const r = await reviewer(() => answer())(limited, signal());
    assert.equal(r.semantic.requests, 1);
    assert.ok(r.gaps.length);
    const empty = await plan({ chars: 1000 }, text);
    assert.equal(empty.batches.length, 0);
    const full = await plan({ parallel: 2 }, text);
    let live = 0,
        peak = 0;
    const result = await reviewer(async (body) => {
        peak = Math.max(peak, ++live);
        await new Promise((resolve) => setTimeout(resolve, 10));
        live--;
        return answer(body.messages[1].content.includes(evidence.quote) ? [evidence] : []);
    })(full, signal());
    assert.equal(peak, 2);
    assert.equal(result.hits[0].start, 27999);
    assert.equal(result.hits[0].state, 'excluded');
    assert.throws(() => planReview(full.report, rules, { parallel: 100 }));
});

test('identical concurrent batches share one call and rebind to their own paths', async () => {
    const repeated = '她拒绝出轨' + 'x'.repeat(20000);
    const report = await scan(
        { card: () => ({ description: repeated }), book: () => ({ entries: { 0: { content: repeated } } }) },
        { avatar: 'a', books: ['A', 'B'] },
        rules,
        signal(),
    );
    const p = planReview(report, rules, { parallel: 3 });
    const result = await reviewer(async (body) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return answer([evidence]);
    })(p, signal());
    assert.equal(result.semantic.requests, 2);
    assert.deepEqual(
        result.hits.map((h) => h.fragment.id),
        ['a', 'A', 'B'],
    );
});

test('host adapter sends only selected content, no chat, file name, proxy or tools', async () => {
    const client = deepSeek(
        () => ({ chat: ['private transcript'], getRequestHeaders: () => ({}) }),
        async (url, options) => {
            assert.equal(url, '/api/backends/chat-completions/generate');
            assert.doesNotMatch(options.body, /private transcript|hidden-file|reverse_proxy|tools|api_key/);
            const body = JSON.parse(options.body);
            assert.equal(body.messages.length, 2);
            assert.equal(body.chat_completion_source, 'deepseek');
            return { ok: true, json: () => answer([evidence]) };
        },
    );
    assert.equal((await reviewer(client)(await plan(), signal())).hits[0].state, 'excluded');
});
