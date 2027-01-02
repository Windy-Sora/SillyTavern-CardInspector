import test from 'node:test';
import assert from 'node:assert/strict';
import { activeRules, createProfile } from '../domain/profiles.js';
import { scan } from '../app/scan.js';
import { analysisPlan } from '../app/pipeline.js';
import { firstRequest } from '../app/preflight.js';
import { estimateModes, recommendMode } from '../app/mode-estimate.js';

const rules = activeRules(createProfile('large', 1)).slice(0, 3);
const selection = { avatar: 'A', books: ['Town'], embedded: false };
const signal = new AbortController().signal;
function fixture(count) {
    let reads = 0;
    return {
        card: async () => ({ description: 'An old town in winter.' }),
        book: async () => {
            reads++;
            return {
                entries: Array.from({ length: count }, (_, id) => ({
                    id,
                    keys: ['冬天'],
                    content: '冬天的小镇下雪了。'.repeat(50) + id,
                })),
            };
        },
        reads: () => reads,
    };
}
for (const lang of ['zh', 'en'])
    test('preview matches independent first requests in ' + lang, async () => {
        const reader = fixture(8);
        const { estimates, advice } = await estimateModes(reader, selection, rules, lang, signal);
        assert.equal(reader.reads(), 1);
        assert.equal(advice.mode, 'avoid');
        for (const mode of ['avoid', 'oneshot', 'focused']) {
            const report = await scan(reader, { ...selection, indexed: true, mode }, rules, signal);
            const stats = firstRequest(analysisPlan(report, mode), report, rules, lang);
            assert.ok(stats.tokens > 0);
            assert.equal(estimates[mode].tokens, stats.tokens);
        }
    });
test('large inputs still show quick and first deep batch when one-shot exceeds capacity', async () => {
    const { estimates, advice } = await estimateModes(fixture(1250), selection, rules, 'zh', signal);
    assert.equal(estimates.oneshot.blocked, true);
    assert.ok(estimates.focused.batches > 1);
    assert.ok(estimates.avoid.sampled);
    assert.equal(advice.reason, 'budget');
});
test('over 16 deep batches still allows a bounded quick estimate', async () => {
    const { estimates, advice } = await estimateModes(fixture(1300), selection, rules, 'en', signal);
    assert.equal(estimates.focused.blocked, true);
    assert.equal(advice.mode, 'avoid');
});
test('incomplete sources and cancelled previews produce no recommendation', async () => {
    assert.equal(
        await estimateModes({ ...fixture(1), book: async () => null }, selection, rules, 'zh', signal),
        null,
    );
    await assert.rejects(estimateModes(fixture(1), selection, rules, 'zh', AbortSignal.abort()), {
        name: 'AbortError',
    });
});
test('advice considers coverage, automation and unavailable plans', () => {
    const data = {
        avoid: { tokens: 9000, sampled: true },
        oneshot: { tokens: 11000 },
        focused: { tokens: 14000 },
    };
    assert.equal(recommendMode(data, false).mode, 'oneshot');
    assert.equal(recommendMode(data, true).mode, 'focused');
    assert.equal(recommendMode({ ...data, avoid: {}, oneshot: {} }, false).mode, 'focused');
    assert.equal(recommendMode({ avoid: {}, oneshot: {}, focused: {} }, true), null);
});
