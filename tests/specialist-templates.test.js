import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builtins, splitVerdict, usesVerdict } from '../domain/specialist-templates.js';
import { exportItems, importItems, stageImport } from '../domain/specialist-transfer.js';
import { prepareSpecialist } from '../app/specialist.js';
import { cases } from './specialist-samples.js';

test('templates are fresh, portable, localized and independent of saved items', () => {
    for (const lang of ['zh', 'en']) {
        const templates = builtins(lang);
        assert.deepEqual(
            templates.map((t) => t.id),
            ['history', 'gore', 'crime', 'gross'],
        );
        const defs = importItems(exportItems(templates));
        assert.ok(defs.every((d) => usesVerdict(d) && d.options.collapsed && d.options.citations));
        const { items } = stageImport([], defs);
        assert.equal(items.length, 4);
        assert.equal(stageImport(items, defs).items, items);
        templates[0].value.options.collapsed = false;
        assert.equal(builtins(lang)[0].value.options.collapsed, true);
    }
    assert.notEqual(builtins('en')[0].value.name, builtins('zh')[0].value.name);
    assert.equal(usesVerdict({ output: '' }), false);
});
test('only a single exact verdict with a body is shown outside the spoiler fold', () => {
    for (const status of ['present', 'optional', 'absent', 'unclear']) {
        assert.deepEqual(splitVerdict('[' + status + ']\r\nDetails'), { status, text: 'Details' });
    }
    for (const text of [
        '[absent]',
        '[absent]\n  ',
        '[absent] spoiler\nbody',
        '[absent]\n[present]\ntext',
        '[bad]\ntext',
        'spoiler',
    ])
        assert.deepEqual(splitVerdict(text), { status: null, text });
});
test('every comparison includes its source and only the requested template', async () => {
    for (const { topic, card } of cases) {
        const templates = builtins();
        const value = templates.find((t) => t.id === topic).value;
        const plan = await prepareSpecialist({
            reader: { card: () => card },
            selection: { avatar: 'test', embedded: !!card.character_book, books: [] },
            signal: new AbortController().signal,
            value,
            language: 'zh',
        });
        const { materials, instruction } = JSON.parse(plan.messages[1].content);
        assert.equal(instruction, value.instruction);
        const target =
            card.character_book?.entries[0].content ??
            card.extensions?.regex_scripts[0].replaceString.slice(3, -4) ??
            card.description;
        assert.ok(JSON.stringify(materials).includes(target));
    }
});
