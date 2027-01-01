import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { spawnSync } from 'node:child_process';

test('production modules are acyclic, syntax valid and imports point inward', () => {
    const allowed = {
        domain: ['domain'],
        app: ['app', 'domain'],
        adapters: ['adapters', 'domain'],
        ui: ['ui', 'app', 'domain'],
    };
    const seen = new Set();
    function visit(file, path = []) {
        assert.ok(!path.includes(file), path.concat(file).join(' -> '));
        if (seen.has(file)) return;
        seen.add(file);
        const check = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
        assert.equal(check.status, 0, check.stderr);
        const source = readFileSync(file, 'utf8');
        const layer = file.split('/')[0];
        if (layer !== 'adapters' && file !== 'index.js') {
            const code = source.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '');
            assert.doesNotMatch(code, /\b(SillyTavern|fetch|extensionSettings)\b\s*[.(]/);
        }
        for (const [, spec] of source.matchAll(/^\s*import\s+(?:[^;'"]+?\s+from\s*)?['"]([^'"]+)['"]/gm)) {
            const target = posix.join(posix.dirname(file), spec);
            if (allowed[layer])
                assert.ok(allowed[layer].includes(target.split('/')[0]), file + ' -> ' + target);
            visit(target, [...path, file]);
        }
    }
    visit('index.js');
    for (const layer of Object.keys(allowed))
        for (const file of readdirSync(layer, { recursive: true }).map((name) =>
            name.replaceAll('\\', '/'),
        )) {
            if (file.endsWith('.js')) assert.ok(seen.has(layer + '/' + file), file);
        }
});
