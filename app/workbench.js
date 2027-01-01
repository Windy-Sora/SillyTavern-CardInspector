import { scan } from './scan.js';
import { revise, editable, cardFile, scriptKeys } from '../domain/revision.js';

async function capture(reader, selection, signal) {
    const card = await reader.card(selection.avatar);
    const books = new Map();
    for (const name of new Set(selection.books)) {
        signal.throwIfAborted();
        books.set(name, await reader.book(name));
    }
    signal.throwIfAborted();
    return structuredClone({ card, books });
}
const fingerprint = (s) => JSON.stringify([s.card, [...s.books]]);
const source = (s) => ({ card: () => s.card, book: (name) => s.books.get(name) });

function candidates(report, card) {
    const targets = new Map();
    const add = (item) => targets.set(targets.size, item);
    const ext = card.extensions ?? {};
    if (ext.RubyAnalyzer)
        add({ type: 'ruby', label: 'RUBY 换为空预设 · 清除所有任务、导演、启动、附加指令和历史引用' });
    if (scriptKeys.some((k) => Object.hasOwn(ext, k)))
        add({ type: 'scripts', label: '移除卡载正则与助手脚本配置 · 界面功能可能失效' });
    if (ext.world) add({ type: 'detach', label: '解除主外部书绑定 · 不删除原书' });
    const linked = new Set(report.deep.ruby.tasks.flatMap((t) => [...t.prompts, ...t.inputs]));
    const prompts = new Set(report.deep.ruby.tasks.flatMap((t) => t.prompts));
    for (const fragment of report.texts) {
        if (fragment.uid == null || !editable(fragment)) continue;
        add({ type: 'entry', fragment, linked: linked.has(fragment), prompt: prompts.has(fragment) });
    }
    const seen = new Set();
    for (const { fragment, start, end, rule } of report.hits) {
        if (!editable(fragment)) continue;
        const key = JSON.stringify([fragment.kind, fragment.id, fragment.path, start, end]);
        if (!seen.has(key)) add({ type: 'text', fragment, start, end, label: rule.label });
        seen.add(key);
    }
    return targets;
}

export async function workbench(reader, selection, rules, signal) {
    const snapshot = await capture(reader, selection, signal);
    const before = fingerprint(snapshot);
    const rescan = (s) => scan(source(s), { ...selection, deep: true }, rules, signal);
    const original = await rescan(snapshot);
    const targets = candidates(original, snapshot.card);
    const actions = new Map(),
        history = [];
    let generation = 0;
    function apply(batch) {
        for (const [id] of batch) if (!targets.has(id)) throw Error('无效选项');
        history.push(batch.map(([id]) => [id, actions.get(id)]));
        for (const [id, action] of batch) {
            if (action) actions.set(id, structuredClone(action));
            else actions.delete(id);
        }
        generation++;
    }
    function set(id, action) {
        apply([[id, action]]);
    }
    const isolation = [...targets].filter(
        ([, t]) => t.prompt || ['ruby', 'scripts', 'detach'].includes(t.type),
    );
    function isolate() {
        apply(isolation.map(([id, t]) => [id, t.prompt ? { mode: 'clear' } : {}]));
    }
    function undo() {
        const change = history.pop();
        if (!change) return;
        for (const [id, old] of change)
            if (old) actions.set(id, old);
            else actions.delete(id);
        generation++;
    }
    async function preview() {
        if (!actions.size) throw Error('尚未选择修改');
        const version = generation;
        const { copy, diff, changedBooks } = revise(snapshot, targets, actions);
        const report = await rescan(copy);
        const warnings = [];
        const metric = (h) => JSON.stringify([h.fragment.kind, h.fragment.id, h.fragment.path, h.rule.id]);
        const baseline = new Set(original.hits.map(metric));
        if (report.hits.some((h) => !baseline.has(metric(h))))
            warnings.push('复扫出现新的规则或字段命中，请检查过滤报告。');
        if (diff.some((d) => d.mode === 'disable')) warnings.push('停用条目仍保留正文，可被直接按键读取。');
        if (diff.some((d) => d.mode === 'clear'))
            warnings.push('清空会使原关键词失效，相关引用可能需要一并处理。');
        if (copy.card.extensions?.world) warnings.push('仍绑定原外部书，导入前请手动改绑。');
        if (changedBooks.size) warnings.push('外部书另存，导入后需手动重新绑定。');
        if (copy.card.character_book && !selection.embedded) warnings.push('未选内嵌书仍随卡保留，未复扫。');
        if (report.deep.ruby.tasks.some((t) => t.enabled))
            warnings.push('仍有 RUBY 任务，禁用条目仍可能被读取。');
        if (report.deep.scripts.length) warnings.push('仍有脚本或外部资源线索。');
        if (report.gaps.length) warnings.push(...report.gaps);
        const files = [{ name: 'CardInspector-copy.json', data: cardFile(copy.card) }];
        for (const name of changedBooks) {
            const index = selection.books.indexOf(name) + 1;
            files.push({ name: 'CardInspector-book-' + index + '.json', data: copy.books.get(name) });
        }
        const verify = () => {
            signal.throwIfAborted();
            if (version !== generation) throw Error('草稿已变化，请重新预览');
        };
        async function recheck() {
            verify();
            const latest = await capture(reader, selection, signal);
            verify();
            if (fingerprint(latest) !== before) throw Error('来源已变化，请重新扫描');
        }
        verify();
        return {
            report,
            warnings,
            diff,
            names: files.map((f) => f.name),
            async importSource() {
                await recheck();
                const main = copy.card.extensions?.world;
                const books = new Map(
                    [...copy.books].filter(([name]) => name === main || changedBooks.has(name)),
                );
                return structuredClone({ card: copy.card, books });
            },
            async exportFile(i) {
                await recheck();
                if (!Number.isInteger(i) || !files[i]) throw Error('文件不存在');
                return { name: files[i].name, content: JSON.stringify(files[i].data, null, 2) };
            },
        };
    }
    return {
        original,
        targets,
        set,
        undo,
        isolate,
        isolationCount: isolation.length,
        preview,
        get: (id) => structuredClone(actions.get(id)),
        get size() {
            return actions.size;
        },
    };
}
