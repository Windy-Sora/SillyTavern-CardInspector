import test from 'node:test';
import assert from 'node:assert/strict';
import { saveDeepSeekKey, keyLabel, saveProviderKey } from '../adapters/keys.js';
import { modelHost } from '../adapters/model.js';

const context = () => ({ getRequestHeaders: () => ({}) });
test('invalid input never reaches the host', async () => {
    for (const value of ['   ', 'bad key', 'first\nsecond']) {
        await assert.rejects(
            saveDeepSeekKey(context, value, () => assert.fail()),
            /完整/,
        );
    }
});
test('a failed restore warns of partial success without echoing the value or retrying', async () => {
    const actions = [];
    const api = { SECRET_KEYS: { DEEPSEEK: 'ds' }, readSecretState: async () => actions.push('refresh') };
    const post = async (url, options) => {
        const action = url.split('/').at(-1);
        actions.push(action);
        if (action === 'read') return Response.json({ ds: [{ id: 'old', active: true }] });
        if (action === 'write') return Response.json({ id: 'new' });
        assert.deepEqual(JSON.parse(options.body), { key: 'ds', id: 'old' });
        throw Error('placeholder-secret');
    };
    await assert.rejects(
        saveDeepSeekKey(context, 'placeholder-secret', post, async () => api),
        (e) => e.message.includes('已写入') && !e.message.includes('placeholder-secret'),
    );
    assert.deepEqual(actions, ['read', 'write', 'rotate', 'refresh']);
});
test('selected key survives reopening and a missing explicit key never falls back to chat', async () => {
    const ctx = { extensionSettings: {}, saveSettingsDebounced() {}, getRequestHeaders: () => ({}) };
    const keys = [{ id: 'default', active: true }, { id: 'selected' }];
    const create = () =>
        modelHost(
            () => ctx,
            async () => keys,
            async (url, opts) => {
                assert.equal(JSON.parse(opts.body).secret_id, 'selected');
                return Response.json({ choices: [] });
            },
        );
    ctx.extensionSettings.cardInspectorKeyId = 'selected';
    const host = create();
    await (await host.resolve(host.selected(), 'test')).client({});
    keys.pop();
    await assert.rejects(host.resolve(host.selected(), 'test'), /密钥不可用/);
});

test('provider labels use local time, a five-character prefix and only the custom host', () => {
    const now = new Date(2026, 0, 2, 3, 4, 5);
    const value = 'sk-ABprivate';
    assert.equal(keyLabel('openai', value, null, now), 'OpenAI · 2026-01-02 03:04:05 · sk-AB…');
    assert.equal(
        keyLabel('custom', value, 'https://demo.invalid:8888/private/v1', now),
        'OpenAI 兼容 (demo.invalid:8888) · 2026-01-02 03:04:05 · sk-AB…',
    );
    assert.ok(!keyLabel('deepseek', '12345', null, now).includes('12345'));
});
test('a named gateway writes its real provider label to the shared compatible key group', async () => {
    const api = {
        SECRET_KEYS: { CUSTOM: 'custom' },
        secret_state: { custom: [{ id: 'new', active: true }] },
        readSecretState: async () => {},
    };
    let body;
    await saveProviderKey(
        'kimi',
        context,
        '  sk-12secret  ',
        async (url, opts) => {
            if (url.endsWith('/read')) return Response.json({});
            body = JSON.parse(opts.body);
            return Response.json({ id: 'new' });
        },
        async () => api,
        'https://api.moonshot.cn/v1',
    );
    assert.equal(body.key, 'custom');
    assert.match(body.label, /^Kimi · 国内 · \d{4}-\d\d-\d\d \d\d:\d\d:\d\d · sk-12…$/);
    assert.equal(body.value, 'sk-12secret');
});
