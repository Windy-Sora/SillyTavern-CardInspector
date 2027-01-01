import { test } from 'node:test';
import assert from 'node:assert/strict';
import { host } from '../adapters/host.js';
import { scan } from '../app/scan.js';
import { catalog, validateProfile, activeRules, createProfile, readSettings } from '../domain/profiles.js';
import { locationOf, detector } from '../domain/detect.js';

const rules = activeRules(createProfile('test', 2));
const selection = { avatar: 'b.png', embedded: true, books: ['same', 'same'] };
const signal = () => new AbortController().signal;
const entry = { id: 7, enabled: false, content: '拒绝出轨' };
const data = { alternate_greetings: ['🙂İ出轨出轨'], character_book: { name: 'same', entries: [entry] } };
const reader = { card: async () => data, book: async () => ({ entries: { k: { ...entry, uid: 42 } } }) };

test('repeated text, exact offsets, disabled entries, same-name sources stay distinct', async () => {
    const before = JSON.stringify(data);
    const report = await scan(reader, selection, rules, signal());
    assert.deepEqual(
        report.hits.map((h) => h.start),
        [3, 5, 2, 2],
    );
    assert.deepEqual(
        report.hits.map((h) => h.fragment.kind),
        ['card', 'card', 'embedded', 'external'],
    );
    assert.equal(report.entries, 2);
    assert.equal(new Set(report.hits.map(locationOf)).size, 4);
    assert.match(locationOf(report.hits[0]), /alternate_greetings\/0/);
    assert.match(locationOf(report.hits[3]), /UID 42 · 已禁用/);
    for (const { fragment, start, end } of report.hits) assert.equal(fragment.text.slice(start, end), '出轨');
    assert.equal(JSON.stringify(data), before);
});

test('all builtins have positive and negative probes, no semantic verdict', () => {
    for (const r of catalog) {
        const detect = detector([r]);
        assert.equal([...detect({ text: '早安' })].length, 0);
        assert.ok([...detect({ text: r.hints[0] })].length);
    }
    for (const text of ['拒绝出轨', '被背叛', 'nTr']) {
        const [hit] = detector(rules)({ text });
        assert.deepEqual(Object.keys(hit), ['rule', 'fragment', 'start', 'end']);
    }
});

test('partial and malformed sources remain visible', async () => {
    for (const book of [
        () => null,
        () => ({}),
        () => ({ entries: [{}] }),
        () => {
            throw Error();
        },
    ]) {
        const r = await scan({ ...reader, book }, selection, rules, signal());
        assert.ok(r.gaps.length);
        assert.equal(r.hits.length, 3);
    }
});

test('cancel stale jobs, limit noisy input', async () => {
    const controller = new AbortController();
    const card = () => {
        controller.abort();
        return data;
    };
    await assert.rejects(scan({ card }, selection, rules, controller.signal), { name: 'AbortError' });
    const r = await scan(
        { card: () => ({ description: '出轨'.repeat(3000) }) },
        { avatar: 'x', books: [] },
        rules,
        signal(),
    );
    assert.equal(r.hits.length, 2000);
    assert.ok(r.gaps.length);
});

test('both list APIs, lazy card reorder, no write access or character change', async () => {
    const ctx = {
        characters: [
            { name: 'x', avatar: 'a.png' },
            { name: 'x', avatar: 'b.png', shallow: true },
        ],
        characterId: 0,
        unshallowCharacter(i) {
            assert.equal(i, 1);
            this.characters[i] = { avatar: 'b.png', data };
        },
        loadWorldInfo: reader.book,
    };
    const api = host(
        () => ctx,
        async () => ['same'],
    );
    assert.deepEqual(
        api.reader.cards().map((c) => c.id),
        ['a.png', 'b.png'],
    );
    const snap = await api.reader.card('b.png');
    snap.alternate_greetings.pop();
    assert.equal(data.alternate_greetings.length, 1);
    assert.equal(ctx.characterId, 0);
    assert.equal(Object.hasOwn(api.reader, 'save'), false);
    assert.equal((await api.reader.book('same')).entries.k.uid, 42);
    ctx.getWorldInfoNames = () => ['another'];
    await assert.rejects(api.reader.book('same'));
    ctx.characters.pop();
    await assert.rejects(api.reader.card('b.png'));
});

test('custom hints are literals and import projects only validated fields', () => {
    const p = createProfile('probe', 4);
    p.custom.push({ id: 'custom-1', label: 'probe', category: 'local', hints: ['.*'], script: 'do not run' });
    p.preferences['custom-1'] = { enabled: true, severity: 'block' };
    const restored = readSettings({ active: 0, profiles: [p] }).profiles[0];
    assert.equal(restored.custom[0].script, undefined);
    assert.equal([...detector(activeRules(restored))({ text: 'abc.*' })][0].start, 3);
    for (const id of ['__proto__', 'constructor', 'breach', '']) {
        p.custom[0].id = id;
        assert.throws(() => validateProfile(p));
    }
    assert.throws(() => readSettings({ active: 1, profiles: [p] }));
    assert.throws(() => validateProfile({ ...restored, schemaVersion: 2 }));
});
