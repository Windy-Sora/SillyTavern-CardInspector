import { maxItems, newId, validEntry, validateLibrary, uniqueName } from './library.js';
import { customKey } from './compose.js';
import { catalog } from './profiles.js';

const format = 'CardInspector.risks';
export const maxBytes = 4 * 1024 * 1024;

// Compare normalized content independently of presentation, object ordering and generated IDs.
export function fingerprint({ profile: p }) {
    const rules = p.custom.map((r) => JSON.stringify([customKey(r), p.preferences[r.id]])).sort();
    return JSON.stringify([
        p.strictness,
        p.allowances,
        p.history,
        Object.entries(p.ranges ?? {})
            .map(([id, rows]) => {
                const custom = p.custom.find((r) => r.id === id);
                return [custom ? customKey(custom) : id, rows];
            })
            .sort(),
        Object.entries(p.tags).sort(),
        catalog.map((r) => p.preferences[r.id]),
        rules,
        (p.waivers ?? [])
            .map((w) => {
                const target = p.custom.find((r) => r.id === w.rule);
                return JSON.stringify([target ? customKey(target) : w.rule, w.text, w.enabled]);
            })
            .sort(),
    ]);
}
export function pack(items) {
    const text = JSON.stringify({ format, version: 1, items: items.map(validEntry) }, null, 2);
    if (new TextEncoder().encode(text).length > maxBytes) throw Error('文件超过 4 MiB，请分批导出。');
    return text;
}
export function unpack(text) {
    if (new TextEncoder().encode(text).length > maxBytes) throw Error('文件超过 4 MiB');
    const data = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (data?.schemaVersion === 1)
        return [validEntry({ id: newId(), description: '', visible: true, profile: data })];
    if (
        data?.format !== format ||
        data.version !== 1 ||
        !Array.isArray(data.items) ||
        !data.items.length ||
        data.items.length > maxItems
    )
        throw Error('不支持的方案文件');
    return data.items.map(validEntry);
}
// Parse the complete batch before prompting. Changes are staged until a single final save.
export function merge(state, incoming, resolve = () => 'skip') {
    const items = state.items.slice();
    const stats = { added: 0, updated: 0, skipped: 0 };
    const keys = items.map(fingerprint);
    for (const raw of incoming) {
        const item = validEntry(raw);
        const key = fingerprint(item);
        if (keys.includes(key)) {
            stats.skipped++;
            continue;
        }
        let index = items.findIndex((i) => i.id === item.id);
        if (index < 0) index = items.findIndex((i) => i.profile.name === item.profile.name);
        if (index >= 0) {
            const action = resolve(items[index], item);
            if (action === 'replace') {
                const old = items[index];
                items[index] = {
                    ...item,
                    id: old.id,
                    visible: old.visible,
                    profile: {
                        ...item.profile,
                        name: uniqueName(
                            items.filter((i) => i !== old),
                            item.profile.name,
                        ),
                    },
                };
                keys[index] = key;
                stats.updated++;
                continue;
            }
            if (action !== 'copy') {
                stats.skipped++;
                continue;
            }
            item.id = newId();
            item.profile.name = uniqueName(items, item.profile.name + ' 副本');
        }
        items.push({ ...item, visible: true });
        keys.push(key);
        stats.added++;
    }
    return { state: validateLibrary({ ...state, items }), stats };
}
