import test from 'node:test';
import assert from 'node:assert/strict';
import { inspection } from '../app/check.js';
import { routeFor, modelHost } from '../adapters/model.js';
import { assess, projection } from '../domain/assessment.js';
import { activeRules, createProfile, validateProfile } from '../domain/profiles.js';
import { scan } from '../app/scan.js';

const context = {
    mainApi: 'openai',
    chatCompletionSettings: {
        chat_completion_source: 'custom',
        custom_url: 'https://test.invalid/v1',
        custom_include_body: 'untrusted',
        proxy_password: 'private',
    },
    getChatCompletionModel: () => 'provider/model:free',
    getRequestHeaders: () => ({}),
};
const keys = [{ id: 'a' }, { id: 'b', active: true }];
test('explicit DeepSeek, active DeepSeek, then current ST transport with no unrelated overrides', async () => {
    assert.equal(routeFor(context, keys, 'a', 'ds').fields.secret_id, 'a');
    assert.equal(routeFor(context, keys, 'auto', 'ds').fields.secret_id, 'b');
    assert.throws(() => routeFor(context, [], 'a', 'ds'));
    assert.throws(() => routeFor({ ...context, mainApi: 'other' }, [], 'auto'));
    const host = modelHost(
        () => context,
        async () => [],
        async (url, { body }) => {
            assert.equal(url, '/api/backends/chat-completions/generate');
            assert.deepEqual(JSON.parse(body), {
                chat_completion_source: 'custom',
                custom_url: 'https://test.invalid/v1',
                messages: [],
            });
            return { ok: true, json: () => ({}) };
        },
    );
    const route = await host.resolve('auto', 'ds');
    assert.equal(route.model, 'provider/model:free');
    await route.client({ messages: [] });
});
test('custom rule without hints requires definition', () => {
    const p = createProfile('demo');
    p.custom = [{ id: 'custom-a', category: 'custom', label: 'rule', hints: [] }];
    p.preferences['custom-a'] = { enabled: true, severity: 'block' };
    assert.throws(() => validateProfile(p));
    p.custom[0].definition = 'plain language';
    assert.equal(activeRules(validateProfile(p)).at(-1).definition, 'plain language');
});
test('verdict prioritizes incomplete coverage, preserves positive evidence', () => {
    const decide = (state, gaps = [], reviewed = 1) =>
        assess({ semantic: { total: 1, reviewed }, gaps, hits: [{ rule: { severity: 'block' }, state }] });
    assert.equal(decide('confirmed').verdict, '不建议游玩');
    assert.equal(decide('optional').verdict, '谨慎游玩');
    assert.equal(decide('excluded').verdict, '未发现雷点');
    assert.equal(decide('confirmed', [], 0).verdict, '检查未完成');
    assert.equal(decide('forced', ['来源读取失败']).definite, 1);
    assert.equal(decide('excluded', ['来源读取失败']).verdict, '检查未完成');
});
const rules = activeRules(createProfile('demo'));
const signal = new AbortController().signal;
async function sample() {
    return scan(
        {
            card: async () => ({
                description: 'demo',
                extensions: {
                    RubyAnalyzer: {
                        activePresetId: 'A',
                        presets: [
                            {
                                id: 'A',
                                tasks: [{ enabled: true, promptKey: 'probe', displayName: 'PRIVATE_TASK' }],
                            },
                        ],
                    },
                },
                character_book: { entries: [{ keys: ['probe'], content: 'info', enabled: false }] },
            }),
        },
        { avatar: 'PRIVATE_FILE', books: [], embedded: true, deep: true },
        rules,
        signal,
    );
}
test('route scoped consent, cancellation, no extension content, no silent failover', async () => {
    const report = await sample();
    assert.ok(projection(report).texts.every((f) => !f.format));
    const run = inspection();
    let calls = 0,
        ask = 0;
    const resolve = async () => ({
        identity: 'a',
        model: 'm',
        client: async (body) => {
            calls++;
            assert.doesNotMatch(JSON.stringify(body), /PRIVATE_TASK|PRIVATE_FILE/);
            assert.match(JSON.stringify(body), /prompts/);
            return {
                choices: [{ finish_reason: 'stop', message: { content: '{"complete":true,"findings":[]}' } }],
            };
        },
    });
    const yes = () => {
        ask++;
        return true;
    };
    assert.equal(
        await run(
            report,
            rules,
            resolve,
            () => false,
            signal,
            () => {},
        ),
        undefined,
    );
    assert.equal(calls, 0);
    for (let i = 0; i < 2; i++)
        assert.ok((await run(report, rules, resolve, yes, signal, () => {})).complete);
    assert.equal(calls, 1);
    assert.equal(ask, 1);
    const broken = async () => ({
        identity: 'b',
        model: 'm',
        client: async () => {
            throw Error('private');
        },
    });
    const result = await run(report, rules, broken, yes, signal, () => {});
    assert.equal(ask, 2);
    assert.equal(result.verdict, '检查未完成');
    assert.doesNotMatch(JSON.stringify(result), /private/);
    assert.equal(calls, 1);
});
