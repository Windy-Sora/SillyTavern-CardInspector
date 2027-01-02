import { resolveCitations } from './evidence.js';

// Local identities never enter the provider payload. Keep each occurrence's trigger metadata.
function describe(f, ref, source) {
    return {
        ref,
        source,
        kind: f.kind,
        field: f.triggerBatch
            ? 'triggerKeys'
            : f.replacement
              ? 'regexStory'
              : f.path.split('/').at(-1).replace(/^\d+$/, 'item'),
        disabled: f.disabled,
        condition: f.condition,
        probability: f.probability,
        links: [],
    };
}
function appendParts(parts, text, refs, size) {
    for (let start = 0; start < text.length; ) {
        let end = Math.min(start + size, text.length);
        if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
        parts.push({ id: parts.length, start, text: text.slice(start, end), refs });
        if (end === text.length) break;
        start = end - Math.min(240, Math.floor(size / 4));
        if (/[\uDC00-\uDFFF]/.test(text[start])) start--;
    }
}

function connect(deep, byFragment) {
    const link = (fragment, meta) => byFragment.get(fragment)?.meta.links.push(meta);
    const taskIds = new Map(deep.ruby.tasks.map((task, i) => [task.preset + ':' + task.index, i]));
    const tasks = deep.ruby.tasks.map((task, i) => {
        const keys = {};
        for (const role of ['prompts', 'inputs']) {
            keys[role] = [];
            for (const fragment of task[role]) {
                const src = byFragment.get(fragment);
                if (!src) continue;
                keys[role].push(src.meta.ref);
                link(fragment, {
                    task: i,
                    role,
                    enabled: task.enabled,
                    manual: task.manual,
                    gated: task.gated,
                    constant: task.outputConstant,
                    outputDisabled: task.outputDisabled,
                });
            }
        }
        return {
            id: i,
            path: task.path,
            ...keys,
            previous: task.previous.map((n) => taskIds.get(task.preset + ':' + n)),
            enabled: task.enabled,
            manual: task.manual,
            gated: task.gated,
        };
    });
    deep.variables.forEach((v, i) => {
        for (const role of ['reads', 'writes'])
            for (const use of v[role]) link(use.fragment, { variable: i, role, condition: use.condition });
    });
    for (const { source, target } of deep.keywords) {
        const to = byFragment.get(target);
        if (to) link(source, { mayTrigger: to.meta.ref });
    }
    return tasks;
}

export function sourceIndex(report, size = 18000) {
    if (!Number.isInteger(size) || size < 16 || size > 28000) throw Error('分段长度无效');
    const sources = [],
        parts = [],
        groups = new Map(),
        byFragment = new Map(),
        books = new Map();
    for (const f of report.texts) {
        if (f.format) continue;
        const key = JSON.stringify([f.kind, f.id]);
        if (!books.has(key)) books.set(key, books.size);
        const ref = sources.length;
        const source = {
            fragment: f,
            identity: JSON.stringify([f.kind, f.id, f.version, f.uid, f.path]),
            meta: describe(f, ref, books.get(key)),
        };
        sources.push(source);
        byFragment.set(f, source);
        if (!groups.has(f.text)) groups.set(f.text, []);
        groups.get(f.text).push(ref);
    }
    const tasks = connect(report.deep, byFragment);
    for (const [text, refs] of groups) appendParts(parts, text, refs, size);
    const index = { sources, parts, tasks };
    return { schemaVersion: 1, ...index, resolve: (citations) => resolveCitations(index, citations) };
}
