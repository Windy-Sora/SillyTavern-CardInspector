import assert from 'node:assert/strict';
import test from 'node:test';
import { englishTags, englishGroups } from '../domain/tag-en.js';
import { tags, searchTags, setTag, shortcuts } from '../domain/tags.js';
import { activeRules, createProfile } from '../domain/profiles.js';
import { decisionMessages } from '../domain/decision.js';
import { setLanguage, languageChoice, tr } from '../ui/locale.js';
import { displayTag, ruleLabel, groupName } from '../ui/tag-display.js';

test('every catalog ID and group has a complete English entry', () => {
    assert.deepEqual([...englishTags.keys()].sort(), tags.map((t) => t.id).sort());
    assert.deepEqual(new Set(Object.keys(englishGroups)), new Set(tags.map((t) => t.group)));
    assert.equal(new Set([...englishTags.values()].map((x) => x.name)).size, tags.length);
    for (const [id, tag] of englishTags) {
        for (const key of ['name', 'aliases', 'meaning', 'boundary']) {
            assert.ok(tag[key]?.trim(), id + ' ' + key);
            assert.doesNotMatch(tag[key], /\p{Script=Han}/u);
        }
    }
});

test('bilingual labels, aliases, references and IDs resolve to the original tags', () => {
    for (const t of tags) {
        const en = englishTags.get(t.id);
        for (const term of [
            t.name,
            en.name,
            t.id,
            ...t.aliases.split('、'),
            ...en.aliases.split(', '),
            ...t.refs.replaceAll('~', '').split(' '),
        ].filter(Boolean))
            assert.ok(searchTags(term).includes(t), t.id + ' ' + term);
        assert.equal(searchTags(t.id)[0].id, t.id);
        assert.equal(searchTags(en.name)[0].id, t.id);
    }
});

test('mixed search respects group, selection, short acronyms and distinct NTR perspectives', () => {
    const ids = (q) => searchTags(q).map((t) => t.id);
    assert.equal(ids('ＯＳＡＮＡＮＡＪＩＭＩ')[0], 'T080');
    assert.equal(ids('Ｎｅｔｏｒａｒｅ')[0], 'T037');
    assert.equal(ids('netori')[0], 'T040');
    assert.ok(!ids('ntr').includes('T158'));
    assert.ok(ids('玩家 NTR').includes('T038'));
    assert.ok(ids('world 全女').includes('T015'));
    assert.deepEqual(ids('he'), ids('ＨＥ'));
    assert.equal(ids('g513')[0], 'T037');
    assert.equal(ids('non‑consent')[0], 'T152');
    assert.equal(ids('childhood_friend')[0], 'T080');
    assert.deepEqual(
        searchTags('NTR', 'NTR & betrayal', { T039: true }).map((t) => t.id),
        ['T039'],
    );
    assert.deepEqual(searchTags('NTR', '角色气质'), []);
    assert.deepEqual(searchTags(''), tags);
});

test('English display leaves saved data, canonical tag fields and model requests untouched', () => {
    const previous = languageChoice();
    const p = createProfile('青梅竹马', 4);
    for (const id of ['T080', 'T042', 'T345']) setTag(p, id, 'block');
    const saved = JSON.stringify([p, tags]);
    const messages = () => decisionMessages({ items: [], partial: false }, activeRules(p), 'oneshot');
    try {
        setLanguage('zh');
        const before = messages();
        assert.equal(ruleLabel({ id: 'breach', label: '出轨' }), '出轨');
        setLanguage('en');
        for (const t of tags) {
            const shown = displayTag(t);
            assert.equal(shown.name, englishTags.get(t.id).name);
            assert.equal(shown.alternate, t.name);
            assert.equal(shown.group, groupName(t.group));
            assert.equal(shown.id, t.id);
            assert.equal(shown.refs, t.refs);
        }
        for (const preset of shortcuts) {
            assert.doesNotMatch(tr(preset.name) + tr(preset.description), /\p{Script=Han}/u);
        }
        assert.equal(ruleLabel({ id: 'breach', label: '出轨' }), 'Cheating');
        assert.equal(ruleLabel({ id: 'custom-12', label: '出轨' }), '出轨');
        assert.deepEqual(messages(), before);
        assert.equal(JSON.stringify([p, tags]), saved);
    } finally {
        setLanguage(previous);
    }
});
