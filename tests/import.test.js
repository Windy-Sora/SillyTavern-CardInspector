import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareCopy, parseCopy } from '../domain/import-plan.js';
import { createImport } from '../app/import-copy.js';
import { importHost } from '../adapters/import-host.js';
import { workbench } from '../app/workbench.js';
import { activeRules, createProfile } from '../domain/profiles.js';
const token = 'feed'.repeat(6);
const sample = () => ({
    card: { name: '旧名', description: '描述', first_mes: '开始', extensions: { world: 'shared' } },
    books: new Map([['shared', { entries: { 2: { uid: 2, key: ['A'], content: 'key' } } }]]),
});
const input = () => ({
    card: {
        name: '甲',
        description: 'D',
        first_mes: 'F',
        character_book: { entries: [{ id: 1, keys: ['a'], content: 'ok', enabled: true }] },
    },
    books: new Map(),
});
function mock() {
    const objects = new Map(),
        writes = [],
        logs = [];
    const port = {
        token: () => token,
        convert: (b) => ({
            entries: Object.fromEntries(
                b.entries.map((e) => [
                    e.id,
                    { uid: e.id, key: e.keys, content: e.content, disable: !e.enabled },
                ]),
            ),
        }),
        exists: (j) => objects.has(j.name),
        read: (j) => structuredClone(objects.get(j.name)),
        record: (r) => logs.push(r),
        writeBook: (name, data) => {
            objects.set(name, structuredClone(data));
            writes.push(name);
        },
        writeCard: (file) => {
            const name = file.data.name + '.png';
            objects.set(name, structuredClone(file.data));
            writes.push(name);
            return name;
        },
    };
    return { port, objects, writes, logs };
}
const start = (port, value = sample(), signal = new AbortController().signal) =>
    createImport(port, () => value, signal);

test('embedded conversion never mutates source and duplicate UIDs fail before writing', async () => {
    const source = input(),
        { port, writes, objects } = mock();
    const original = JSON.stringify(source.card);
    const job = await start(port, source);
    assert.equal(writes.length, 0);
    await job.run();
    assert.equal(objects.get(writes[1]).extensions.world, writes[0]);
    assert.equal(JSON.stringify(source.card), original);
    assert.equal(objects.get(writes[0]).entries[1].content, 'ok');
    await assert.rejects(job.run());
    source.card.character_book.entries.push(source.card.character_book.entries[0]);
    await assert.rejects(start(port, source), /UID/);
    assert.throws(() => parseCopy('{"spec":"other"}'));
});

test('shared primary book cloned and extra book isolated, no original mutations', async () => {
    const a = sample(),
        { port, writes, objects, logs } = mock();
    objects.set('shared', structuredClone(a.books.get('shared')));
    a.books.set('extra', { entries: {} });
    const job = await start(port, a);
    const rows = await job.run();
    assert.equal(rows.length, 3);
    assert.ok(rows.every((r) => r.state === 'verified'));
    assert.equal(objects.get(writes[2]).extensions.world, writes[0]);
    assert.equal(rows[1].primary, false);
    assert.deepEqual(objects.get('shared'), a.books.get('shared'));
    assert.ok(!JSON.stringify(logs).includes('描述'));
    assert.equal(a.card.extensions.world, 'shared');
});

test('unknown main book, stale content, name collisions and broken journal fail closed', async () => {
    const a = sample(),
        { port, writes, objects } = mock();
    assert.throws(() => prepareCopy({ ...a, books: new Map() }, token, port.convert));
    const job = await start(port, a);
    a.card.description = 'changed';
    await assert.rejects(job.run(), /来源/);
    for (const row of job.receipt()) {
        objects.set(row.name, { old: true });
        await assert.rejects((await start(port)).run(), /占用/);
        objects.clear();
    }
    port.record = () => {
        throw Error();
    };
    await assert.rejects((await start(port)).run(), /清单/);
    assert.equal(writes.length, 0);
});

test('lost response after write resumes by reading, without duplicate writes', async () => {
    for (const method of ['writeCard', 'writeBook']) {
        const { port, writes } = mock();
        const original = port[method];
        port[method] = (...args) => {
            original(...args);
            throw Error('offline');
        };
        const job = await start(port);
        await assert.rejects(job.run(), /offline/);
        const rows = await job.run();
        assert.ok(rows.every((r) => r.state === 'verified'));
        assert.equal(writes.length, 2);
    }
});

test('mismatched readback never causes another write or binding', async () => {
    const { port, writes, objects } = mock();
    const write = port.writeBook;
    port.writeBook = (name, data) => {
        write(name, data);
        objects.get(name).entries[2].content = 'changed';
    };
    const job = await start(port);
    await assert.rejects(job.run(), /回读/);
    await assert.rejects(job.run(), /回读/);
    assert.equal(writes.length, 1);
});

test('interruption between book and card, double clicks, and injected collisions', async () => {
    const { port, writes } = mock(),
        ctrl = new AbortController();
    const write = port.writeBook;
    port.writeBook = (...args) => {
        write(...args);
        ctrl.abort();
    };
    const job = await start(port, sample(), ctrl.signal);
    const first = job.run();
    await assert.rejects(job.run(), /正在/);
    await assert.rejects(first, { name: 'AbortError' });
    assert.equal(writes.length, 1);
    const other = mock();
    let calls = 0;
    other.port.exists = () => ++calls === 3;
    await assert.rejects((await start(other.port)).run(), /占用/);
    assert.equal(other.writes.length, 0);
});

test('workbench creates isolated copy of modified world and detects stale source', async () => {
    const a = sample(),
        { port, writes, objects } = mock();
    const signal = new AbortController().signal;
    const session = await workbench(
        { card: () => a.card, book: (n) => a.books.get(n) },
        { avatar: 'x', books: ['shared'] },
        activeRules(createProfile('all', 1)),
        signal,
    );
    const [id] = [...session.targets].find(([, t]) => t.type === 'entry');
    session.set(id, { mode: 'disable' });
    const result = await session.preview();
    const job = await createImport(port, result.importSource, signal);
    await job.run();
    assert.ok(objects.get(writes[0]).entries[2].disable);
    assert.equal(a.books.get('shared').entries[2].disable, undefined);
    session.undo();
    await assert.rejects(result.importSource(), /草稿/);
});

test('no implicit use of stale item.world or embedded source name', () => {
    const data = sample();
    data.books.get('shared').entries[2].world = 'old';
    data.books.get('shared').originalData = { name: 'old' };
    const { copies } = prepareCopy(data, token, mock().port.convert);
    assert.equal(copies[0].content.originalData.name, copies[0].name);
    assert.equal(copies[0].content.entries[2].world, undefined);
    assert.equal(data.books.get('shared').entries[2].world, 'old');
});

test('adapter sends no replace flag or preserved file name', async () => {
    const port = importHost(
        () => ({ getRequestHeaders: () => ({ 'Content-Type': 'application/json' }) }),
        async (path, request) => {
            assert.equal(path, '/api/characters/import');
            assert.deepEqual([...request.body.keys()], ['file_type', 'avatar']);
            assert.equal(request.headers.has('content-type'), false);
            return { ok: true, json: async () => ({ file_name: 'new' }) };
        },
    );
    assert.equal(await port.writeCard({ data: { name: 'new' } }), 'new.png');
});
