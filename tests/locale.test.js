import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { tr, setLanguage, interfaceLocale, languageChoice } from '../ui/locale.js';
import { english } from '../ui/en.js';
import { presetTitle } from '../ui/preset-title.js';
import { original } from '../domain/library.js';

test('follow the host locale, fall back to English, and honor explicit choices', () => {
    for (const host of ['zh', 'zh-CN', 'zh_TW', 'ZH-Hans']) assert.equal(interfaceLocale('auto', host), 'zh');
    for (const host of ['en-US', 'de', 'ja', 'zhx']) assert.equal(interfaceLocale('auto', host), 'en');
    assert.equal(interfaceLocale('zh', 'en'), 'zh');
    assert.equal(interfaceLocale('en', 'zh'), 'en');
    assert.throws(() => setLanguage('fr'));
});

test('translations do not rename custom presets or alter filter data', () => {
    const before = languageChoice();
    try {
        const originalPreset = original('betrayal');
        const saved = JSON.stringify(originalPreset);
        setLanguage('en');
        assert.equal(presetTitle(originalPreset), 'Cheating & betrayal');
        assert.equal(presetTitle({ ...originalPreset, id: 'user-1' }), '出轨背叛');
        assert.equal(presetTitle({ ...originalPreset, profile: { name: '关闭' } }), '关闭');
        assert.equal(JSON.stringify(originalPreset), saved);
        assert.equal(tr('unknown'), 'unknown');
        assert.equal(tr('constructor'), 'constructor');
        setLanguage('zh');
        assert.equal(presetTitle(originalPreset), '出轨背叛');
    } finally {
        setLanguage(before);
    }
});

test('all literal UI translation calls have English entries', () => {
    const ui = new URL('../ui/', import.meta.url);
    for (const file of ['../index.js', ...readdirSync(ui).filter((x) => x.endsWith('.js'))]) {
        const src = readFileSync(new URL(file, ui), 'utf8');
        for (const [, key] of src.matchAll(/\btr\(\s*'([^']*)'/g))
            assert.ok(Object.hasOwn(english, key), file + ' ' + key);
    }
});
