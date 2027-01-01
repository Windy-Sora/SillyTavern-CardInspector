import test from 'node:test';
import assert from 'node:assert/strict';
import { tagRows, groupEvidence, headline, scopeNote } from '../ui/report-model.js';

const sample = {
    complete: false,
    errors: [],
    findings: [],
    decision: { mode: 'avoid', sampled: true, sent: 3, total: 60 },
};
const hit = {
    rule: { severity: 'block' },
    state: 'confirmed',
    fragment: { kind: 'card', id: 'x', path: '/data/scenario' },
    start: 0,
    end: 7,
};
test('partial, failed and complete scans remain distinct', () => {
    assert.match(headline(sample)[0], /抽查/);
    assert.match(scopeNote(sample), /3\/60/);
    assert.match(headline({ ...sample, errors: ['timeout'] })[0], /未完成/);
    assert.equal(
        headline({ ...sample, complete: true, decision: { all: true }, verdict: '未发现雷点' })[0],
        '无雷点',
    );
    assert.match(headline(sample, true)[0], /喜好/);
});
test('blocking, optional, uncertain and advisory results remain distinct', () => {
    const title = (h) => headline({ ...sample, findings: [h] })[0];
    assert.match(title(hit), /不推荐/);
    assert.match(title({ ...hit, state: 'pending' }), /谨慎核查/);
    assert.match(title({ ...hit, state: 'optional' }), /谨慎核查/);
    assert.match(title({ ...hit, rule: { severity: 'warn' } }), /谨慎核查/);
    assert.match(headline({ ...sample, errors: ['retry'], findings: [hit] })[0], /雷点.*未完成/);
});
test('group exact references only and rank strong findings first without mutating input', () => {
    const pending = { ...hit, state: 'pending' };
    const other = { ...pending, fragment: { ...hit.fragment, id: 'y' } };
    const items = [other, pending, hit];
    assert.deepEqual(groupEvidence(items), [[hit, pending], [other]]);
    assert.equal(items[0], other);
});

test('one state label per row, preserving different judgments and removing repeated labels', () => {
    const h = (label, state = 'confirmed') => ({ rule: { label }, state });
    assert.deepEqual(tagRows([h('A'), h('B'), h('A'), h('A', 'pending')]), [
        { state: 'confirmed', labels: ['A', 'B'] },
        { state: 'pending', labels: ['A'] },
    ]);
});

test('report folds known copies only, preserving different offsets and explanations', () => {
    const alias = { ...hit.fragment, id: 'other' };
    const copy = { ...hit, fragment: alias, summary: 'second' };
    const later = { ...copy, start: 8, end: 12 };
    const groups = groupEvidence([copy, hit, later], 'standard', new Map([[hit.fragment, [alias]]]));
    assert.equal(groups.length, 2);
    assert.equal(groups[0][0].fragment, hit.fragment);
    assert.equal(groups[0][0].summary, 'second');
    assert.equal(copy.fragment, alias);
});
