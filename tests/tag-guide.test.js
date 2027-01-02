import test from 'node:test';
import assert from 'node:assert/strict';
import { tags } from '../domain/tags.js';
import { guideTag, guideExample, relatedTags } from '../domain/tag-guide.js';
import { englishTags } from '../domain/tag-en.js';
import { ruleGuide } from '../ui/tag-guide.js';

test('each catalog entry has a bilingual explanation and links to distinct, valid neighbors', () => {
    for (const tag of tags) {
        assert.equal(guideTag(tag.id), tag);
        for (const t of [tag, englishTags.get(tag.id)]) assert.ok(t.name && t.meaning && t.boundary, tag.id);
        const links = relatedTags(tag.id);
        assert.ok(links.length, tag.id);
        assert.equal(new Set(links).size, links.length);
        for (const link of links) {
            assert.ok(link && link !== tag, tag.id);
            assert.ok(relatedTags(link.id).includes(tag));
        }
    }
});
test('legacy rules map to the right entry; examples and related topics never change tag definitions', () => {
    const before = JSON.stringify(tags);
    assert.equal(guideTag('third').id, 'T041');
    assert.equal(guideTag('past').id, 'T062');
    assert.ok(relatedTags('T062').some((t) => t.id === 'T346'));
    assert.ok(relatedTags('T037').some((t) => t.id === 'T042'));
    for (const lang of ['zh', 'en']) {
        const ex = guideExample('T062', lang);
        assert.ok(ex.yes && ex.no && ex.yes !== ex.no);
    }
    assert.equal(JSON.stringify(tags), before);
});
test('custom rules keep their own wording, exceptions, subject and timing', () => {
    const r = {
        id: 'custom-a',
        label: 'NTR',
        definition: '<b>test</b>',
        subject: 'A',
        time: 'B',
        exclusions: 'C',
    };
    const t = ruleGuide(r);
    assert.equal(t.meaning, r.definition);
    assert.deepEqual([t.subject, t.time, t.boundary], ['A', 'B', 'C']);
    assert.deepEqual(relatedTags(r.id), []);
    assert.equal(guideExample(r.id, 'zh'), null);
});
