import test from 'node:test';
import assert from 'node:assert/strict';
import { chapters, readInsights, insightPacket, notesFrom } from '../domain/insights.js';

test('impact requires same-rule evidence, with fallbacks and no duplicate grades', () => {
    const refs = [{ fragment: { text: 'story' }, start: 0 }];
    const sources = new Map([
        ['N1', { refs }],
        ['H1', { refs, rule: 'one' }],
    ]);
    const result = readInsights(
        {
            overview: 'intro',
            overviewRefs: ['N1'],
            impacts: [
                { rule: 'two', refs: ['H1'] },
                { rule: 'two', refs: ['N1'] },
                { rule: 'one', refs: ['H1'], grade: '80%' },
                { rule: 'one', refs: ['H1'] },
            ],
        },
        sources,
        new Map([
            ['one', '一'],
            ['two', '二'],
        ]),
    );
    assert.equal(result.missing, 1);
    assert.equal(result.impacts[0].grade, '无法确定');
    assert.equal(result.impacts[0].fields.length, 5);
    assert.equal(result.impacts.length, 1);
});

test('synthesis caps repeated evidence and keeps private paths and scripts local', () => {
    const fragment = { text: 'abc'.repeat(200), path: 'private' };
    const span = { fragment, start: 0, end: 160 };
    const notes = notesFrom(
        [
            { text: 'ok', refs: [1] },
            { text: 'bad', refs: [2] },
        ],
        new Map([
            [1, { span }],
            [2, { span: { fragment: { format: 'js', text: 'script' } } }],
        ]),
    );
    assert.equal(notes.length, 1);
    const findings = Array.from({ length: 200 }, (_, i) => ({
        ...span,
        rule: { id: String(i) },
        state: 'confirmed',
    }));
    const packet = insightPacket(
        notes,
        { findings, coverage: { rows: [] } },
        [{ id: 'F1', sources: [span] }],
        3000,
    );
    assert.ok(packet.messages.reduce((n, m) => n + m.content.length, 0) <= 3000);
    assert.doesNotMatch(packet.messages[1].content, /private|script|bad/);
});

test('a chapter can reuse valid sources but never inherits missing or broken citations', () => {
    const sources = new Map([['N1', { refs: [{ fragment: { text: 'story' }, start: 0 }] }]]);
    const overview = { overview: 'A story', overviewRefs: ['N1'] };
    const supported = { text: 'Choose carefully.', refs: ['N1'] };
    const result = readInsights(
        {
            ...overview,
            sections: {
                play: supported,
                cast: null,
                mechanics: { text: 'unsupported', refs: ['N1', 'T1'] },
                advice: supported,
            },
        },
        sources,
        new Map(),
    );
    assert.deepEqual(
        result.sections.map((s) => s.title),
        [chapters.play, chapters.advice],
    );
    assert.deepEqual(result.omitted, [
        { title: chapters.cast, reason: 'unsupported' },
        { title: chapters.mechanics, reason: 'uncited' },
    ]);
    const partial = readInsights(
        { ...overview, sections: { cast: { text: ' ', refs: ['N1'] } } },
        sources,
        new Map(),
    );
    assert.deepEqual(
        partial.omitted.map((o) => o.reason),
        ['missing', 'invalid', 'missing', 'missing'],
    );
    assert.throws(() => readInsights({ ...overview, overviewRefs: ['N9'] }, sources, new Map()), /缺少来源/);
});

test('both guide languages share chapter criteria and the same evidence payload', () => {
    const packet = (lang) =>
        insightPacket([], { findings: [], coverage: { rows: [] } }, [], 24000, lang).messages;
    const zh = packet('zh'),
        en = packet('en');
    assert.deepEqual(zh[1], en[1]);
    for (const key of Object.keys(chapters)) {
        const guide = (msgs) => msgs[0].content.split('\n').find((line) => line.startsWith(key + '：'));
        assert.ok(guide(zh));
        assert.equal(guide(zh), guide(en));
    }
    assert.match(en[0].content, /English guide/);
});
