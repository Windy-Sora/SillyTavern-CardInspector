import test from 'node:test';
import assert from 'node:assert/strict';
import { scan } from '../app/scan.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { compose } from '../domain/compose.js';
import { loadLibrary } from '../domain/library.js';
import { relationshipWeight, refutesPending } from '../domain/relationship-context.js';
import { evidenceGuidance } from '../domain/evidence-guidance.js';
import { cases, story } from './relationship-samples.js';

const { rules, policy } = compose(loadLibrary());
const signal = new AbortController().signal;
test('boundary context outranks an isolated prohibition; contradictions are retained', () => {
    assert.ok(relationshipWeight('作者声明：禁止NTR') < 0);
    assert.ok(relationshipWeight('禁止二创，但她后来真的背叛了玩家') >= 0);
    assert.ok(relationshipWeight('并非没有出轨') >= 0);
    for (const text of ['此前已分手', '二月才复婚', '此事为误传', 'They broke up in May.'])
        assert.ok(relationshipWeight(text) > 0);
    assert.match(evidenceGuidance([{ id: 'T037' }]), /分手/);
    assert.doesNotMatch(evidenceGuidance([{ id: 'T303' }]), /分手/);
});
test('all pairs keep both the creator statement and the narrative available to the model', async () => {
    for (const sample of cases) {
        const card = story(sample);
        const report = await scan(
            { card: () => card },
            { avatar: 'test', indexed: true, embedded: !!card.character_book, books: [], mode: 'focused' },
            rules,
            signal,
        );
        const sources = report.index.sources.map((x) => x.fragment.text);
        for (const text of [sample[2], ...sample[3], sample[4]].filter(Boolean))
            assert.ok(sources.includes(text), sample[0]);
    }
});
test('a pending review requires explicit counterevidence, not silence or a different anchor', async () => {
    const card = story([
        'probe',
        false,
        '有人怀疑周岚出轨。',
        ['一月她已经分手。', '证据显示二月她才与另一人开始交往。'],
    ]);
    const report = await scan(
        { card: () => card },
        { avatar: 'test', books: [], embedded: true, indexed: true, mode: 'avoid' },
        rules,
        signal,
    );
    const plan = analysisPlan(report, 'avoid');
    for (const outcome of ['silence', 'wrong', 'missing', 'valid']) {
        let count = 0;
        const route = {
            model: 'mock',
            async client(body) {
                const packet = JSON.parse(body.messages[1].content);
                const lines = packet.materials.flatMap((m) => m.fields.flatMap((f) => f[1]));
                const ref = (word) => lines.find((l) => l[1].includes(word))[0];
                const anchor = ref('怀疑');
                const result = { checked: packet.materials.map((m) => m.id), hits: [] };
                if (!count++)
                    result.hits = [{ rule: 'breach', state: 'pending', scope: 'other', refs: [anchor] }];
                else {
                    assert.match(body.messages[0].content, /dismissal/);
                    if (outcome !== 'silence')
                        result.dismissal = {
                            rule: 'breach',
                            reason: 'timeline',
                            refs: [outcome === 'wrong' ? 999 : anchor, ref('分手')],
                        };
                    if (outcome === 'missing') result.checked = [];
                }
                return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(result) } }] };
            },
        };
        const result = await analyze({ report, plan, rules, policy, signal, route, progress() {} });
        assert.equal(count, 2);
        assert.equal(result.findings.length, outcome === 'valid' ? 0 : 1, outcome);
        assert.equal(result.complete, outcome !== 'missing');
    }
});
test('a separate author disclaimer or incompatible opening cannot clear a scene', () => {
    const fact = (ref, path, text) => ({
        source: { kind: 'card', field: 'description' },
        span: { ref, start: 0, fragment: { path, text } },
    });
    const packet = {
        items: [1, 2],
        spans: new Map([
            [1, fact(1, '/data/first_mes', '两人正在交往。')],
            [2, fact(2, '/data/creator_notes', '禁止二创出轨。')],
        ]),
    };
    const hit = { state: 'pending', ref: 1, start: 0, rule: { id: 'breach' } };
    const receipt = {
        found: [],
        issues: [],
        checked: new Set([1, 2]),
        dismissal: { rule: 'breach', reason: 'negated', refs: [1, 2] },
    };
    assert.equal(refutesPending(receipt, packet, hit), false);
    packet.spans.set(2, fact(2, '/data/alternate_greetings/0', '他们已分手。'));
    receipt.dismissal.reason = 'timeline';
    assert.equal(refutesPending(receipt, packet, hit), false);
});
