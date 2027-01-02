import test from 'node:test';
import assert from 'node:assert/strict';
import { samples, sampleCard } from './regex-samples.js';
import { regexProse, originalRange, originalLine } from '../domain/regex-prose.js';
import { scan } from '../app/scan.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { compose } from '../domain/compose.js';
import { loadLibrary } from '../domain/library.js';

const signal = new AbortController().signal;
const { rules, policy } = compose(loadLibrary());
const extract = (text) =>
    regexProse({ format: 'regex', path: '/data/extensions/regex_scripts/0/replaceString', text });
const inspect = (card, mode) =>
    scan(
        { card: () => card },
        { avatar: 'mock', books: [], embedded: !!card.character_book, indexed: true, mode },
        rules,
        signal,
    );
test('exact UTF-16 offsets and line numbers survive comments, emoji and inline tags', () => {
    const src =
        '<!-- secret -->\n<section title="a > b">🌙她<b>出轨</b>了。</section>\n<p>这是另一个句子。</p>';
    const fragment = extract(src);
    assert.equal(fragment.text, '🌙她出轨了。\n这是另一个句子。');
    for (const [part, line] of [
        ['出轨', 2],
        ['另一个', 3],
    ]) {
        const start = fragment.text.indexOf(part);
        const range = originalRange(fragment, start, start + part.length);
        assert.equal(src.slice(range.start, range.end), part);
        assert.equal(originalLine(fragment, start), line);
    }
});
test('no technical fields, unsafe markup or dynamic code become review material', () => {
    for (const raw of [
        '<ScRiPt>CI_PRIVATE</sCrIpT>',
        '<!-- CI_PRIVATE',
        '<style>CI_PRIVATE',
        '<a title="CI_PRIVATE">故人</a>',
        '<div onclick="CI_PRIVATE">NTR</div>',
        '{{getvar::CI_PRIVATE}}',
        'const token="CI_PRIVATE";',
        '<img src="https://example.invalid/CI_PRIVATE">',
        '$1',
    ])
        assert.equal(extract(raw), null, raw);
    for (const path of ['findRegex', 'scriptName', 'trimStrings/0', 'settings/replaceString'])
        assert.equal(
            regexProse({
                format: 'regex',
                path: '/data/extensions/regex_scripts/1/' + path,
                text: '她背着玩家秘密交往。',
            }),
            null,
        );
});
test('technical matches cannot consume the story hint budget', async () => {
    const card = sampleCard(samples.find((s) => s[0] === 'inline'));
    card.extensions.regex_scripts[0].findRegex = '出轨'.repeat(3000);
    const report = await inspect(card, 'avoid');
    assert.equal(report.localHints.length, 2000);
    assert.ok(report.hits.some((h) => h.rule.id === 'breach' && h.fragment.replacement));
});
for (const mode of ['avoid', 'oneshot', 'focused']) {
    test(mode + ': 16 pairs preserve story material, never score raw regex matches', async () => {
        for (const sample of samples) {
            const [id, , , book] = sample;
            const report = await inspect(sampleCard(sample), mode);
            assert.ok(report.localHints.length, id);
            assert.ok(report.hits.every((h) => !h.fragment.format));
            const plans = analysisPlan(report, mode);
            let sent = '';
            const route = {
                model: 'mock',
                async client(body) {
                    const packet = JSON.parse(body.messages[1].content);
                    const { materials, targets } = packet;
                    sent += JSON.stringify(materials);
                    const rows = targets?.map((id) => {
                        const m = materials.find((m) => m.id === id);
                        return [
                            id,
                            'read',
                            m.fields[0][1][0][0],
                            (m.checks ?? []).map((rule) => [rule, 'excluded', '', 'other']),
                        ];
                    });
                    const answer = {
                        rows,
                        checked: materials.map((m) => m.id),
                        hits: [],
                        clear: rules.map((r) => r.id),
                    };
                    return {
                        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer) } }],
                    };
                },
            };
            const result = await analyze({
                report,
                plan: plans,
                rules,
                policy,
                signal,
                route,
                progress() {},
            });
            assert.equal(result.complete, true, id + ' ' + result.errors);
            assert.deepEqual(result.findings, [], id);
            assert.doesNotMatch(sent, /CI_PRIVATE|<script>|<style>|<nav>|data-tab|<button>|<!--/);
            if (book) assert.ok(sent.includes(book));
            if (sample[2] && !book) assert.match(sent, /regexStory/);
            if (id === 'inline') assert.ok(sent.includes('私下与同事出轨并维持恋人关系'));
        }
    });
}

test('inline English spacing and actor macros preserve relationship context', () => {
    assert.equal(extract('She <b>cheated</b> on {{user}}').text, 'She cheated on {{user}}');
    assert.equal(extract('她仍在和他交往，却瞒着{{user}}').text, '她仍在和他交往，却瞒着{{user}}');
    assert.doesNotMatch(extract('她告诉{{user}}：{{getvar::private}}有人在门外。').text, /private/);
});
