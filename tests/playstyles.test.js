import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSelection, currentProfile, keyOf, copyChoices } from '../ui/playstyles.js';
import { readSettings, activeRules } from '../domain/profiles.js';
import { shortcuts, relationshipPlans } from '../domain/tags.js';
import { explanationsFor } from '../ui/report-model.js';

test('legacy selections stay editable, new installs default to exclusive', () => {
    const old = readSettings(null);
    old.active = 2;
    assert.equal(loadSelection(null).playstyle, 'exclusive');
    for (const playstyle of [undefined, 'removed', 'custom']) {
        const state = loadSelection({ ...old, playstyle });
        assert.equal(state.playstyle, 'custom');
        assert.deepEqual(currentProfile(state), old.profiles[2]);
    }
});
test('every shortcut round-trips independently of custom rules', () => {
    const state = loadSelection(null);
    const before = structuredClone(state.profiles);
    assert.equal(new Set(shortcuts.map(keyOf)).size, shortcuts.length);
    for (const plan of shortcuts) {
        const playstyle = keyOf(plan);
        assert.ok(playstyle);
        const next = loadSelection({ ...state, playstyle });
        const profile = currentProfile(next);
        assert.equal(profile.name, plan.name);
        const risks = activeRules(profile).filter((r) => !r.positive);
        assert.ok(risks.length);
        if (relationshipPlans.includes(plan))
            for (const id of ['breach', 'third', 'T037'])
                assert.ok(risks.some((r) => r.id === id && r.severity === 'block'));
        profile.tags = {};
        assert.deepEqual(next.profiles, before);
        assert.deepEqual(currentProfile(next), currentProfile({ ...state, playstyle }));
    }
});
test('copy only replaces built-in choices on a draft', () => {
    const state = loadSelection(null);
    const draft = structuredClone(state.profiles[0]);
    draft.preferences.manual = { enabled: true, severity: 'warn' };
    draft.strictness = 'strict';
    const plan = shortcuts.find((p) => p.plan === 'harem');
    copyChoices(draft, plan);
    assert.equal(draft.strictness, 'strict');
    assert.ok(draft.preferences.manual.enabled);
    assert.ok(draft.allowances.harem);
    assert.ok(!state.profiles[0].allowances.harem);
    assert.deepEqual(draft.tags, currentProfile({ ...state, playstyle: 'harem' }).tags);
});
test('one explanation per distinct text with all relevant labels, no clipping', () => {
    const hit = (label, summary) => ({ rule: { label }, summary });
    const text = 'x'.repeat(512);
    assert.deepEqual(
        explanationsFor([hit('a', text), hit('b', text), hit('c', ' '), hit('d', 'other'), hit('d')]),
        [
            { text, labels: ['a', 'b'] },
            { text: 'other', labels: ['d'] },
        ],
    );
});
