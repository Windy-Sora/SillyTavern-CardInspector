import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scan } from '../app/scan.js';
import { planReview } from '../app/review.js';
import { activeRules, createProfile, validateProfile } from '../domain/profiles.js';

const rules = activeRules(createProfile('all', 1));
function run(entries, extensions = {}, deep = true) {
    const card = { description: 'hello', extensions, character_book: { entries } };
    const before = JSON.stringify(card);
    return scan(
        { card: () => card },
        { avatar: 'x', embedded: true, books: [], deep },
        rules,
        new AbortController().signal,
    ).then((r) => {
        assert.equal(JSON.stringify(card), before);
        return r;
    });
}
const ruby = {
    activePresetId: 'a',
    jailbreak: { items: [{ enabled: true }] },
    presets: [
        {
            id: 'a',
            referencePool: [{ varName: 'ref', entryKey: 'input' }],
            director: { enabled: true },
            tasks: [
                {
                    enabled: true,
                    promptKey: 'job',
                    useReferences: ['ref'],
                    outputKey: 'new',
                    outputConstant: true,
                    outputDisable: 0,
                    outputVarName: 'out',
                    useOutputs: ['out'],
                    enableJailbreak: true,
                    keywordScanEnabled: true,
                    keywordScanKeywords: ['cue'],
                },
            ],
        },
    ],
};

test('disabled RUBY direct reference survives recursion bans and own-output cycle', async () => {
    const r = await run(
        [
            {
                id: 12,
                enabled: false,
                keys: ['job,second'],
                content: '多角关系',
                extensions: { exclude_recursion: true },
            },
            {
                id: 44,
                enabled: true,
                keys: ['input'],
                content: '隐瞒',
                extensions: { prevent_recursion: true },
            },
        ],
        { RubyAnalyzer: ruby },
    );
    const [t] = r.deep.ruby.tasks;
    assert.ok(t.gated && t.enabled && t.director && t.override && t.output);
    assert.ok(t.outputConstant && !t.outputDisabled);
    assert.equal(t.prompts[0].uid, '12');
    assert.ok(t.prompts[0].disabled);
    assert.deepEqual(t.previous, [0]);
    assert.deepEqual(t.rules.map((r) => r.id).sort(), ['parallel', 'secrecy']);
    assert.deepEqual(
        t.direct.map((r) => r.id),
        ['parallel'],
    );
    assert.throws(() => planReview(r, rules));
});

test('ambiguous keys, missing references and unknown active preset remain visible', async () => {
    const r = await run(
        [
            { keys: ['job'], content: 'a' },
            { keys: ['job'], content: 'b' },
            { comment: 'input', keys: [], content: 'x' },
        ],
        { RubyAnalyzer: { ...ruby, activePresetId: 'missing' } },
    );
    const [t] = r.deep.ruby.tasks;
    assert.equal(t.prompts.length, 2);
    assert.equal(t.inputs.length, 0);
    assert.equal(t.enabled, false);
    assert.equal(r.deep.ruby.gaps.length, 3);
});

test('three-entry chain links literal variable delta to a conditional gate and target', async () => {
    const r = await run([
        { id: 1, content: '{"op":"delta","path":"/hero/score","value":1}' },
        { id: 2, content: "<% if (_.get('hero.score') >= 3) { %>雪夜<% } %>" },
        { id: 3, keys: ['雪夜'], content: '隐藏事件' },
    ]);
    assert.equal(r.deep.variables.length, 1);
    assert.ok(r.deep.variables[0].reads[0].condition);
    const [c] = r.deep.chains;
    assert.deepEqual([c.source.uid, c.middle.uid, c.target.uid], ['1', '2', '3']);
    assert.deepEqual([c.first, c.last], ['变量', '关键词']);
});

test('both world-book formats respect disabled recursion and zero probability', async () => {
    const entries = [
        { id: 1, content: '雪夜' },
        { id: 2, keys: ['雪夜'], content: '隐藏事件' },
    ];
    assert.equal((await run(entries)).deep.keywords.length, 1);
    for (const [i, attrs] of [
        [0, { preventRecursion: true }],
        [0, { enabled: false }],
        [1, { excludeRecursion: true }],
        [1, { extensions: { exclude_recursion: true } }],
        [0, { extensions: { prevent_recursion: true } }],
        [1, { extensions: { useProbability: true, probability: 0 } }],
    ]) {
        const copy = structuredClone(entries);
        Object.assign(copy[i], attrs);
        assert.deepEqual((await run(copy)).deep.keywords, []);
    }
});
test('script text, disabled regexes and hostile patterns never execute or enter normal scan', async () => {
    const extensions = {
        regex_scripts: [
            {
                disabled: true,
                findRegex: '(a+)+$',
                replaceString: '<script>globalThis.__ciExecuted=true;triggerSlash("/ruby task 1");</script>',
            },
        ],
        tavern_helper: { scripts: [{ content: '{{setvar::score::4}} {{getvar::score}}' }] },
        RubyAnalyzer: { ...ruby, apiKey: 'SENSITIVE_FIXTURE' },
    };
    const r = await run([], extensions);
    assert.equal(r.deep.scripts[0].fragment.disabled, true);
    assert.equal(globalThis.__ciExecuted, undefined);
    assert.ok(r.deep.scripts[0].flags.some((f) => f.code === 'command'));
    assert.equal(r.deep.variables[0].writes.length, 1);
    assert.equal(r.deep.variables[0].reads.length, 1);
    assert.ok(!JSON.stringify(r).includes('SENSITIVE_FIXTURE'));
    const standard = await run([], extensions, false);
    assert.ok(!JSON.stringify(standard).includes('__ciExecuted'));
});
test('unknown structures, dynamic names and deeply nested configurations are bounded', async () => {
    let child = {};
    for (let i = 0; i < 25; i++) child = { child };
    const r = await run([], { scripts: { s: '_.get(variable)', child }, unknownConfig: { hidden: 'abc' } });
    for (const gap of ['动态变量名', '未解析', '结构过大']) assert.ok(r.gaps.some((s) => s.includes(gap)));
});
test('negations and conditional evidence are signposted without suppressing them', async () => {
    const r = await run([{ id: 1, content: '禁止背叛。如果出轨，分支结束。' }]);
    assert.equal(r.hits.length, 2);
    assert.deepEqual(r.hits.map((h) => h.markers[0]).sort(), ['附近含否定或限制', '附近含条件或判定'].sort());
});

test('local and global variable scopes stay separate', async () => {
    const r = await run([
        { id: 1, content: '{{setglobalvar::n::1}}' },
        { id: 2, content: '{{getvar::n}}' },
    ]);
    assert.equal(r.deep.variables.length, 2);
});

test('new rules are opt-in when restoring pre-M3 profiles', () => {
    const p = createProfile('legacy', 1);
    delete p.preferences.privacy;
    const restored = validateProfile(p);
    assert.equal(restored.preferences.privacy.enabled, false);
    assert.equal(restored.preferences.breach.enabled, true);
});
