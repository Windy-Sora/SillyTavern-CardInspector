import test from 'node:test';
import assert from 'node:assert/strict';
import { topics } from '../ui/help-topics.js';

test('help chapters have unique destinations, searchable text and valid related links', () => {
    const ids = new Set(topics.map((topic) => topic.id));
    assert.equal(ids.size, topics.length);
    for (const topic of topics) {
        assert.ok(topic.title.trim() && topic.steps.length);
        for (const [label, text] of topic.steps) assert.ok(label.trim() && text.trim());
        for (const id of topic.related) {
            assert.ok(ids.has(id), topic.id + ' links to missing chapter ' + id);
            assert.notEqual(id, topic.id);
        }
    }
});
