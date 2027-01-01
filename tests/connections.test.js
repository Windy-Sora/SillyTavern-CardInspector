import test from 'node:test';
import assert from 'node:assert/strict';
import { modelHost } from '../adapters/model.js';
import {
    connectionTitle,
    readConnections,
    putConnection,
    deleteConnection,
    selectConnection,
} from '../domain/connections.js';
import { probe } from '../app/probe.js';
const url = 'https://one.invalid/v1';
const entry = { source: 'custom', url, model: 'alpha', keyId: 'key-1' };
function setup(settings = {}) {
    const ctx = {
        extensionSettings: settings,
        saveSettingsDebounced() {},
        getRequestHeaders: () => ({}),
        mainApi: 'openai',
        chatCompletionSettings: { chat_completion_source: 'openai' },
        getChatCompletionModel: () => 'current-model',
    };
    const calls = [];
    const create = () =>
        modelHost(
            () => ctx,
            async () => [{ id: 'key-1' }, { id: 'key-2' }],
            async (path, opts) => {
                calls.push({ path, body: JSON.parse(opts.body) });
                return Response.json(
                    path.endsWith('/status')
                        ? { data: [{ id: 'alpha' }] }
                        : { choices: [{ message: { content: 'OK' } }] },
                );
            },
        );
    return { ctx, calls, create };
}
test('same provider supports multiple endpoints, models and shared keys. Reopen, edit inactive, switch and delete', async () => {
    const { ctx, calls, create } = setup();
    const host = create();
    const a = (await host.saveConnection(entry, '', true)).selected;
    const b = (await host.saveConnection({ ...entry, model: 'beta' })).selected;
    const c = (
        await host.saveConnection({ ...entry, keyId: 'key-2', url: 'https://other.invalid/v1' }, '', true)
    ).selected;
    assert.equal(new Set([a, b, c]).size, 3);
    const next = create();
    assert.equal(next.selected(), c);
    await next.saveConnection({ ...entry, id: a, name: ' renamed ', model: 'gamma' });
    assert.equal(next.selected(), c);
    assert.equal(next.connections().items[0].name, 'renamed');
    for (const [id, model, base] of [
        [b, 'beta', url],
        [a, 'gamma', url],
        [c, 'alpha', 'https://other.invalid/v1'],
    ]) {
        next.selectConnection(id);
        const reopened = create();
        await probe(await reopened.resolve(reopened.selected()));
        assert.equal(calls.at(-1).body.model, model);
        assert.equal(calls.at(-1).body.custom_url, base);
    }
    next.deleteConnection(b);
    assert.equal(next.selected(), c);
    next.deleteConnection(c);
    assert.equal(next.selected(), 'current');
    assert.equal((await next.resolve('current')).model, 'current-model');
    await assert.rejects(next.resolve(b));
    assert.equal((await next.resolve(a)).model, 'gamma');
    assert.ok(calls.every((c) => c.path.endsWith('/generate')));
    assert.ok(!JSON.stringify(ctx.extensionSettings).includes('apiKey'));
});
test('read-only migration of multiple provider settings preserves selection and never resurrects deleted profiles', async () => {
    const old = {
        cardInspectorKeyId: 'api:custom',
        cardInspectorConnections: { custom: entry, deepseek: { model: 'ds', keyId: 'key-1' } },
    };
    const before = structuredClone(old);
    const { create } = setup(old);
    assert.equal(create().connections().items.length, 2);
    assert.equal((await create().resolve(create().selected())).model, 'alpha');
    assert.deepEqual(old, before);
    create().deleteConnection('api:custom');
    assert.equal(create().connections().items.length, 1);
    await assert.rejects(create().resolve('api:custom'));
});
test('duplicate generated names are disambiguated, invalid changes leave state intact', () => {
    const a = putConnection(readConnections({}), entry);
    const b = putConnection(a, entry);
    assert.notEqual(...b.items.map(connectionTitle));
    assert.throws(() => putConnection(b, { ...entry, id: 'missing' }));
    assert.throws(() => deleteConnection(b, 'current'));
    assert.throws(() => selectConnection(b, 'gone'));
    assert.throws(() => readConnections({ cardInspectorLinks: { version: 2, items: [] } }));
    assert.equal(b.items.length, 2);
});
test('preview uses unsaved key only for the exact requested endpoint, no key or config writes', async () => {
    const { ctx, calls, create } = setup();
    const host = create();
    const value = 'fake-token-for-preview';
    const draft = { ...entry, keyId: '' };
    await host.listModels('custom', draft, undefined, value);
    const route = await host.resolve('api:custom', '', draft, value);
    await probe(route);
    assert.ok(!route.identity.includes(value));
    assert.deepEqual(ctx.extensionSettings, {});
    for (const { body, path } of calls) {
        assert.ok(!path.includes('secrets'));
        assert.equal(body.custom_url, url);
        assert.equal(JSON.parse(body.custom_include_headers).Authorization, 'Bearer ' + value);
        assert.notEqual(body.secret_id, 'key-1');
    }
    await assert.rejects(host.listModels('custom', { ...draft, url: 'file:///tmp/foo' }, undefined, value));
    assert.equal(calls.length, 2);
});

test('custom credentials require confirmation once and remain scoped after deletion', async () => {
    const { create, calls } = setup();
    const host = create();
    assert.equal((await host.keys('custom', url))[0].unbound, true);
    await assert.rejects(host.saveConnection(entry), /确认/);
    await assert.rejects(host.listModels('custom', entry), /确认/);
    const id = (await host.saveConnection(entry, '', true)).selected;
    const equivalent = 'https://ONE.invalid:443/v1/chat/completions/';
    assert.equal((await host.keys('custom', equivalent))[0].unbound, false);
    await host.listModels('custom', { ...entry, url: equivalent });
    host.deleteConnection(id);
    const reopened = create();
    for (const other of [
        { source: 'qwen', url },
        { source: 'custom', url: url + '/different' },
        { source: 'custom', url: 'http://one.invalid/v1' },
        { source: 'custom', url: 'https://two.invalid/v1' },
    ]) {
        const draft = { ...entry, ...other };
        assert.ok(!(await reopened.keys(other.source, other.url)).some((k) => k.id === entry.keyId));
        await assert.rejects(reopened.saveConnection(draft, '', true), /冲突/);
        await assert.rejects(reopened.resolve('api:' + other.source, '', draft), /冲突/);
        await assert.rejects(reopened.listModels(other.source, draft), /冲突/);
    }
    assert.equal(calls.length, 1);
});
test('ambiguous legacy custom bindings are blocked regardless of profile order', async () => {
    const { create, calls } = setup({
        cardInspectorLinks: {
            version: 1,
            selected: 'a',
            items: [
                { ...entry, id: 'a' },
                { ...entry, id: 'b', source: 'kimi' },
            ],
        },
    });
    const host = create();
    await assert.rejects(host.resolve('a'), /冲突/);
    await assert.rejects(host.resolve('b'), /冲突/);
    host.deleteConnection('a');
    await assert.rejects(create().resolve('b'), /冲突/);
    assert.equal(calls.length, 0);
});
