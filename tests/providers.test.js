import test from 'node:test';
import assert from 'node:assert/strict';
import { modelHost } from '../adapters/model.js';
import { endpoint, providers, transport } from '../domain/providers.js';
import { probe } from '../app/probe.js';
import { modelIds } from '../adapters/providers.js';
import { textRoute } from '../adapters/text-route.js';
import { saveProviderKey } from '../adapters/keys.js';

function fixture() {
    const calls = [];
    const ctx = {
        mainApi: 'openai',
        extensionSettings: {},
        getChatCompletionModel: () => 'current',
        getRequestHeaders: () => ({}),
        saveSettingsDebounced() {},
        chatCompletionSettings: { chat_completion_source: 'siliconflow', siliconflow_endpoint: 'cn' },
    };
    const create = () =>
        modelHost(
            () => ctx,
            async (source) => [{ id: source + '-id', active: true }],
            async (url, opts) => {
                calls.push({ url, body: JSON.parse(opts.body), signal: opts.signal });
                return Response.json(
                    url.endsWith('/status')
                        ? { data: [{ id: 'z' }, { id: 'a' }, { id: 'a' }] }
                        : { choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }] },
                );
            },
        );
    return { host: create(), create, ctx, calls };
}
const url = 'https://example.invalid/v1';
test('independent connections save only transport preferences and use their own keys', async () => {
    for (const source of Object.keys(providers)) {
        const { host, create, ctx, calls } = fixture();
        const keyId = transport(source) + '-id';
        const config = { keyId, model: 'some-model', url, apiKey: 'never persist', chat: 'private' };
        await host.saveConnection({ ...config, source }, '', true);
        const reopened = create();
        assert.equal(reopened.connections().items.find((i) => i.id === reopened.selected()).source, source);
        const route = await reopened.resolve(reopened.selected());
        const signal = new AbortController().signal;
        assert.deepEqual(await reopened.listModels(source, config, signal), ['a', 'z']);
        await probe(route, signal);
        const [status, generate] = calls.slice(-2);
        assert.ok(status.url.endsWith('/status'));
        assert.ok(generate.url.endsWith('/generate'));
        for (const req of [status, generate]) {
            assert.equal(req.signal, signal);
            assert.equal(req.body.secret_id, keyId);
            assert.equal(req.body.chat_completion_source, transport(source));
            assert.equal(req.body.custom_url, transport(source) === 'custom' ? url : undefined);
        }
        assert.equal(generate.body.messages.length, 1);
        assert.equal(generate.body.model, 'some-model');
        assert.ok(!JSON.stringify([ctx.extensionSettings, calls]).match(/never persist|private/));
        assert.equal(ctx.chatCompletionSettings.chat_completion_source, 'siliconflow');
    }
});
test('missing explicit credential fails closed, keyless custom does not use the active key', async () => {
    const { host, calls } = fixture();
    await assert.rejects(host.resolve('api:custom', '', { model: 'm', url, keyId: 'gone' }), /密钥不可用/);
    await assert.rejects(host.listModels('custom', { url, keyId: '' }), /密钥/);
    assert.equal(calls.length, 0);
    await probe(
        await host.resolve('api:custom', '', {
            model: 'local',
            url: 'http://localhost:11434/v1',
            keyId: 'none',
        }),
    );
    assert.equal(calls[0].body.secret_id, 'card-inspector-no-key');
    assert.equal(host.selected(), 'auto');
});
test('compatible base URLs and model catalog normalization', () => {
    assert.equal(endpoint(url + '/chat/completions/'), url);
    for (const bad of [
        'ftp://example.invalid',
        'https://user:secret@example.invalid',
        'https://example.invalid?key=x',
        '',
    ])
        assert.throws(() => endpoint(bad));
    assert.deepEqual(modelIds({ models: [{ name: 'models/test' }, 'abc', 'abc', {}] }), ['abc', 'test']);
    assert.throws(() => modelIds({ error: true }));
});
test('current host preserves region and explicit reasoning model adapts token parameters', async () => {
    const { host, calls } = fixture();
    await probe(await host.resolve('current'));
    assert.equal(calls[0].body.siliconflow_endpoint, 'cn');
    await host.saveConnection({ source: 'custom', url, model: 'gpt-5', keyId: 'custom-id' }, '', true);
    for (const format of ['auto', 'classic', 'modern']) {
        const route = await host.resolve('api:custom', '', {
            model: 'gpt-5',
            url,
            keyId: 'custom-id',
            format,
        });
        await route.client({
            model: route.model,
            temperature: 0,
            max_tokens: 345,
            thinking: { type: 'enabled' },
        });
        const { body } = calls.at(-1);
        assert.equal(body[format === 'classic' ? 'max_tokens' : 'max_completion_tokens'], 345);
        assert.equal(body.temperature, format === 'classic' ? 0 : undefined);
        assert.equal(body.thinking, undefined);
    }
});
test('text completion uses isolated prompt, propagates stop reason and cancellation', async () => {
    const signal = new AbortController().signal;
    const route = await textRoute(
        {
            textCompletionSettings: { type: 'ollama' },
            getTextGenServer: () => 'http://localhost:11434',
            TextCompletionService: {
                async processRequest(p, options, extract, s) {
                    assert.equal(s, signal);
                    assert.equal(p.model, 'test');
                    assert.equal(extract, false);
                    assert.equal(p.prompt, 'user\nhello\n\nassistant\n');
                    return { choices: [{ text: 'result', finish_reason: 'length' }] };
                },
            },
        },
        async () => 'test',
    );
    const r = await route.client({ messages: [{ role: 'user', content: 'hello' }], max_tokens: 12 }, signal);
    assert.equal(r.choices[0].finish_reason, 'length');
    assert.equal(r.choices[0].message.content, 'result');
});
test('server secret write restores prior active key for compatible APIs', async () => {
    const entries = [{ id: 'old', active: true }];
    const api = {
        SECRET_KEYS: { CUSTOM: 'custom' },
        secret_state: { custom: entries },
        readSecretState: async () => {},
    };
    const actions = [];
    const key = await saveProviderKey(
        'custom',
        () => ({ getRequestHeaders: () => ({}) }),
        'dummy',
        async (url, options) => {
            actions.push(url.split('/').at(-1));
            if (url.endsWith('read')) return Response.json({ custom: entries });
            const data = JSON.parse(options.body);
            assert.equal(data.key, 'custom');
            if (url.endsWith('write')) entries.push({ id: 'new' });
            if (url.endsWith('rotate')) assert.equal(data.id, 'old');
            return Response.json({ id: 'new' });
        },
        async () => api,
    );
    assert.equal(key, 'new');
    assert.deepEqual(actions, ['read', 'write', 'rotate']);
});
