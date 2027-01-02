import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyEvidence } from '../domain/specialist-evidence.js';
import { prepareSpecialist, singleRequest } from '../app/specialist.js';
import { builtins } from '../domain/specialist-templates.js';

const materials = [
    { id: 'F0', origin: 'opening', fields: [['first_mes', 'The missing journal is found. common phrase']] },
    { id: 'F1', origin: 'alternate', fields: [['item', 'An optional story. common phrase']] },
    {
        id: 'E2',
        origin: 'lore',
        disabled: true,
        fields: [
            ['comment', 'Not evidence'],
            ['content', 'Background notes'],
        ],
    },
];
const present = ['present', 'F0', 'missing journal', 'Found'];
const optional = ['present', 'F1', 'optional story', 'Side story'];
const absent = ['absent', 'F0', 'common phrase', 'No match'];
const check = (...rows) => verifyEvidence(JSON.stringify(rows), materials, 'en');
test('evidence: separate openings, aggregate only validated rows and never leak raw excerpts', () => {
    assert.equal(check(optional).status, 'optional');
    const result = check(present, optional);
    assert.equal(result.status, 'present');
    assert.match(result.text, /Optional/);
    assert.doesNotMatch(result.text, /missing journal/);
    assert.equal(check(absent).status, 'absent');
    assert.equal(check(absent, optional).status, null);
    assert.equal(check(present, absent).status, 'present');
    assert.equal(check(present, absent).partial, true);
});
test('evidence: never turn missing, ambiguous or malformed citations into a clean report', () => {
    for (const row of [
        ['absent', 'E8', 'common phrase', 'wrong'],
        ['absent', 'F0', 'fabricated', 'nothing'],
        ['present', 'E2', 'Not evidence', 'wrong'],
        ['present', 'E2', 'Background notes', 'disabled'],
        ['absent', 'F0', 'is', 'short'],
        ['optional', 'T1', 'missing journal', 'wrong'],
        [],
        ['foo'],
    ])
        assert.equal(check(row).status, null);
    for (const raw of ['', '[]', '{}', '[["absent"', '[absent]\\ntext'])
        assert.equal(verifyEvidence(raw, materials, 'zh').status, null);
    const partial = check(present, ['present', 'E0', 'no match', 'fabricated']);
    assert.equal(partial.partial, true);
    assert.equal(partial.status, 'present');
    assert.doesNotMatch(partial.text, /fabricated/);
});
test('unique misnumbered excerpts resolve to the actual source before assessing routes', () => {
    const result = check(['present', 'E99', 'optional story', 'Side']);
    assert.equal(result.corrected, 1);
    assert.equal(result.status, 'optional');
    assert.match(result.text, /F1/);
});
test('material provenance and verified result survive the complete standalone request', async () => {
    const signal = new AbortController().signal;
    const plan = await prepareSpecialist({
        reader: {
            card: () => ({
                description: 'Main',
                first_mes: 'Opening',
                alternate_greetings: ['Alternative'],
                character_book: { entries: [{ id: 8, keys: ['x'], content: 'Story' }] },
            }),
        },
        selection: { avatar: 'sample', books: [], embedded: true },
        value: builtins('en')[0].value,
        language: 'en',
        signal,
    });
    assert.deepEqual(
        plan.evidence.materials.map((x) => x.origin),
        ['card', 'opening', 'alternate', 'lore'],
    );
    const reply = await singleRequest(plan, {
        client: async () => ({
            choices: [
                {
                    finish_reason: 'stop',
                    message: { content: JSON.stringify([['present', 'F2', 'Alternative', 'Side story']]) },
                },
            ],
        }),
    })(signal);
    assert.equal(reply.status, 'optional');
    assert.match(reply.text, /Optional/);
});

test('bad siblings only invalidate their own evidence, never authorize a negative', () => {
    const result = check(present, ['broken'], null, ['invalid', 'E0', 'missing journal', 'invalid']);
    assert.equal(result.status, 'present');
    assert.equal(result.partial, true);
    assert.deepEqual(result.counts, { received: 4, verified: 1, displayed: 1, rejected: { format: 3 } });
    assert.equal(check(absent, null).status, null);
    assert.equal(check(optional, null).status, null);
    assert.match(check(optional, null).text, /Side story/);
});
test('only complete, unambiguous formatting variants normalize', () => {
    const raw = JSON.stringify(['present', ' [F0] ', 'missing journal', 'Found']);
    assert.equal(verifyEvidence(raw, materials, 'en').status, 'present');
    assert.equal(verifyEvidence(raw.slice(0, -1), materials, 'en').status, null);
    assert.equal(check(['present', 'F0 extra', 'missing journal', 'Bad']).status, null);
});
test('trigger fields cannot serve as narrative evidence or repair targets', () => {
    const lore = [
        {
            id: 'E1',
            origin: 'lore',
            fields: [
                ['item', 'trigger only'],
                ['triggerKeys', 'trigger only'],
                ['content', 'Other evidence.'],
            ],
        },
    ];
    const result = verifyEvidence(JSON.stringify([['present', 'E1', 'trigger only', 'invalid']]), lore, 'en');
    assert.equal(result.status, null);
    assert.equal(result.counts.rejected.unmatched, 1);
});

test('evidence envelopes support older tuples without extracting partial JSON', () => {
    const read = (raw) => verifyEvidence(raw, materials, 'en').status;
    const row = JSON.stringify(present);
    assert.equal(read(JSON.stringify({ rows: [present] })), 'present');
    assert.equal(read(row + ',' + row), 'present');
    assert.equal(read('[' + row + ',]'), 'present');
    assert.equal(read(JSON.stringify({ rows: [absent], hits: [present] })), null);
    assert.equal(read('[' + JSON.stringify(absent) + ',' + row.slice(0, -1)), null);
    assert.equal(read('{"rows":[' + JSON.stringify(absent) + ']'), null);
});
