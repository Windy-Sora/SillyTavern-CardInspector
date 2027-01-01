import { evidenceGuidance } from '../domain/evidence-guidance.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { activeRules, createProfile, validateProfile } from '../domain/profiles.js';
import { applyShortcut, currentRelationshipPlan, relationshipPlans, setTag } from '../domain/tags.js';
import { applyPolicy } from '../domain/policy.js';
import { assess } from '../domain/assessment.js';
import { rating } from '../domain/rating.js';

test('relationship buttons switch without accumulating exclusions or resetting personal preferences', () => {
    let p = createProfile('personal', 1);
    p.strictness = 'strict';
    p.allowances.playerHistory = true;
    p.allowances.open = true;
    setTag(p, 'T064', 'warn');
    p.custom.push({ id: 'custom-1', category: '自定义', label: 'test', definition: 'test', hints: [] });
    p.preferences['custom-1'] = { enabled: true, severity: 'warn' };
    assert.deepEqual(
        relationshipPlans.map((s) => s.shortName),
        ['纯爱', '后宫', '全女'],
    );
    for (const preset of [...relationshipPlans, relationshipPlans[0]]) {
        applyShortcut(p, preset);
        p = validateProfile(JSON.parse(JSON.stringify(p)));
        assert.equal(currentRelationshipPlan(p), preset);
        assert.equal(p.strictness, 'strict');
        assert.equal(p.allowances.playerHistory, true);
        assert.equal(p.allowances.open, false);
        assert.equal(p.allowances.harem, preset.plan === 'harem');
        assert.equal(p.allowances.allFemale, preset.plan === 'allFemale');
        const rules = activeRules(p);
        for (const id of ['T064', 'custom-1', 'ending']) assert.ok(rules.some((r) => r.id === id));
        assert.equal(
            rules.some((r) => r.id === 'T024' && r.severity === 'block'),
            preset.plan === 'exclusive',
        );
        assert.equal(
            rules.some((r) => r.id === 'femaleWorld' && r.positive),
            preset.plan === 'allFemale',
        );
        assert.equal(
            rules.some((r) => r.id === 'T025' && r.positive),
            preset.plan === 'harem',
        );
        assert.ok(!rules.some((r) => ['parallel', 'multiple'].includes(r.id)));
    }
    setTag(p, 'T037', 'accept');
    assert.equal(currentRelationshipPlan(p), undefined);
});

test('no plan exempts NTR, third-party interference or betrayal under a favorable setting', () => {
    for (const preset of relationshipPlans) {
        const p = createProfile('test', 4);
        for (const id of ['T037', 'T041', 'T042']) setTag(p, id, 'like');
        applyShortcut(p, preset);
        const rules = activeRules(validateProfile(p));
        assert.match(evidenceGuidance(rules), /圈外越界及违约/);
        for (const id of ['T037', 'T038', 'third', 'breach', 'T045', 'secrecy']) {
            const rule = rules.find((r) => r.id === id);
            assert.equal(rule.severity, 'block');
            for (const scope of ['player_group', 'all_female']) {
                const span = { fragment: { text: '她们都是玩家的女友，各方一致同意。' }, start: 0, end: 19 };
                const h = { ...span, rule, scope, state: 'confirmed', support: [span] };
                const result = applyPolicy(
                    assess({ hits: [h], gaps: [], semantic: { total: 1, reviewed: 1 } }),
                    p.allowances,
                );
                assert.equal(rating(result).level, 'avoid');
            }
        }
    }
});
