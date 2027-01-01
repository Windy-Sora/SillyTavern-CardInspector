import test from 'node:test';
import assert from 'node:assert/strict';
import { decisionMessages } from '../domain/decision.js';
import { reportCopy } from '../ui/report-copy.js';
import {
    reportLocale,
    setLanguage,
    setReportLanguage,
    languageChoice,
    reportLanguageChoice,
} from '../ui/locale.js';
import { helpTopics } from '../ui/help.js';
import { englishHelp } from '../ui/help-en.js';

test('report choice can follow or override UI without changing an open report', (t) => {
    const previous = [languageChoice(), reportLanguageChoice()];
    t.after(() => {
        setLanguage(previous[0]);
        setReportLanguage(previous[1]);
    });
    setLanguage('en');
    setReportLanguage('auto');
    const copy = reportCopy();
    setLanguage('zh');
    assert.equal(reportLocale(), 'zh');
    assert.equal(copy.stats(1, 1), 'Tags: 1 · Evidence locations: 1');
    assert.equal(reportCopy().stats(1, 1), '1 个标签 · 1 处证据');
    setReportLanguage('en');
    assert.equal(reportLocale(), 'en');
    assert.equal(languageChoice(), 'zh');
    assert.throws(() => setReportLanguage('other'), RangeError);
    assert.equal(reportLocale(), 'en');
});

for (const mode of ['avoid', 'oneshot']) {
    test(mode + ' changes narrative instructions only', () => {
        const packet = { items: [], partial: false };
        const zh = decisionMessages(packet, [], mode);
        const en = decisionMessages(packet, [], mode, null, 'en');
        assert.match(zh[0].content, /中文判定摘要/);
        assert.doesNotMatch(en[0].content, /中文判定摘要/);
        assert.match(en[0].content, /自然英文/);
        assert.deepEqual(zh.slice(1), en.slice(1));
    });
}

test('English help covers every chapter and preserves navigation', () => {
    const zh = helpTopics('zh'),
        en = helpTopics('en');
    assert.deepEqual(Object.keys(englishHelp).sort(), zh.map((x) => x.id).sort());
    for (const [i, topic] of en.entries()) {
        assert.deepEqual(topic.related, zh[i].related);
        assert.ok(topic.steps.length > 0);
        assert.doesNotMatch(JSON.stringify([topic.title, topic.steps, topic.example]), /\p{Script=Han}/u);
    }
});

test('local diagnostics preserve numbers and user-provided strings', () => {
    const { notice } = reportCopy('en');
    assert.match(notice('RUBY 仅核对配置，未读取聊天书或运行时输出'), /Ruby configuration/);
    assert.match(notice('世界书关联较多，仅展示前 250 对'), /250 lorebook/);
    assert.equal(notice('自定义规则 42'), '自定义规则 42');
});

test('only known protocol tokens in generated explanations are localized', () => {
    const source = 'Uses the后台生成 scope ["不确定"]. 保留玩家昵称';
    assert.equal(
        reportCopy('en').explanation(source),
        'Uses the Background generation scope ["Unknown"]. 保留玩家昵称',
    );
    assert.equal(reportCopy('zh').explanation(source), source);
});
