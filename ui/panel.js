import { recoveryButtons } from './recovery-controls.js';
import { interfaceLocale, languageChoice, setLanguage, tr } from './locale.js';
import { helpButton } from './help.js';
import { bookSelection } from '../domain/book-selection.js';
import { riskBar } from './relationship-plans.js';
import { checkpoints } from '../app/checkpoints.js';
import { loadLibrary, validateLibrary } from '../domain/library.js';
import { compose } from '../domain/compose.js';
import { manageLibrary } from './manager.js';
import { actions } from './actions.js';
import { inspection } from '../app/check.js';
import { defaults } from '../app/review.js';
import { connection } from './connection.js';
import { openImport } from './import-copy.js';
import { button, el, row, select, check, label, search } from './dom.js';

const showMoreTools = false;

export function openPanel({ sessions, reader, settings, models, revisionReader, download, importer }) {
    const dialog = el('dialog', '', 'ci-panel ci-main');
    const body = el('div', '', 'ci-main-scroll');
    const header = el('header');
    const content = el('div');
    let state, selected, job;
    const inspect = inspection();
    const cache = checkpoints();
    const pending = sessions?.info();
    selected = pending?.selection;
    const config = { choice: null, model: defaults.model, mode: pending ? 'focused' : 'avoid' };
    const resolve = () => models.resolve(config.choice, config.model);
    const close = () => dialog.close();
    body.append(header, content);
    const foot = el('div', '', 'ci-help-footer');
    function chrome() {
        dialog.lang = interfaceLocale();
        header.replaceChildren(
            row(el('strong', tr('CardInspector  /  角色卡避雷')), button(tr('关闭'), close)),
        );
        const language = select(
            [
                ['auto', tr('跟随酒馆')],
                ['zh', '简体中文'],
                ['en', 'English'],
            ],
            languageChoice(),
            (value) => {
                if (!content.querySelector('.ci-card-title')) return;
                setLanguage(value);
                const entry = document.getElementById('card-inspector-open');
                if (entry) entry.textContent = tr('角色卡避雷 · CardInspector');
                chrome();
                draw();
                foot.querySelector('select').focus();
            },
        );
        language.setAttribute('aria-label', '语言 / Language');
        const switcher = el('label', '🌐', 'ci-language');
        switcher.append(language);
        foot.replaceChildren(switcher, helpButton());
    }
    chrome();
    dialog.append(body, foot);
    document.body.append(dialog);
    dialog.onclose = () => {
        job?.abort();
        cache.clear();
        dialog.remove();
    };
    dialog.showModal();
    try {
        state = loadLibrary(settings.load());
        config.choice = models.selected();
    } catch {
        content.append(el('p', tr('方案损坏或版本过新，已停止加载以免覆盖。')));
        return;
    }

    function save(next) {
        const normalized = validateLibrary(next);
        settings.save(normalized);
        state = normalized;
        return state;
    }
    function draw(edit = false) {
        job?.abort();
        job = new AbortController();
        content.replaceChildren();
        if (edit) return manageLibrary(content, state, save, () => draw());
        choose({
            root: content,
            reader,
            previous: selected,
            signal: job.signal,
            remember: (value) => {
                selected = value;
            },
            back: () => draw(),

            revision: { revisionReader, download, importer },
            ai: {
                sessions,
                current: () => compose(state),
                inspect,
                cache,
                resolve,
                models,
                config,
                plans: (refresh) =>
                    riskBar(
                        () => state,
                        save,
                        () => draw(true),
                        refresh,
                    ),
                importCopy: () => openImport(body, importer),
            },
        });
    }
    draw();
}

function choose({ root, reader, previous, signal, remember, back, revision, ai }) {
    const cards = reader.cards();
    if (!cards.length) {
        root.append(el('p', tr('没有可用角色卡'), 'ci-card-title'));
        return;
    }
    const current = cards.find((c) => c.id === previous?.avatar) ?? cards.find((c) => c.current) ?? cards[0];
    const picker = select(
        cards.map((c) => [c.id, c.label]),
        current.id,
        refresh,
    );
    const options = el('div');
    picker.className = 'ci-wide';
    picker.setAttribute('aria-label', tr('角色卡'));
    root.append(el('p', tr('角色卡'), 'ci-card-title'), picker, options);
    let sequence = 0;
    async function refresh() {
        const token = ++sequence;
        const avatar = picker.value;
        const saved = previous?.avatar === avatar ? previous : null;
        // A language switch during an async read must keep the new card, not the previous one.
        remember(saved ?? { avatar });
        options.replaceChildren(el('p', tr('读取来源清单…')));
        const [result, books] = await Promise.allSettled([reader.card(avatar), reader.names()]);
        if (signal.aborted || sequence !== token) return;
        options.replaceChildren();
        if (!result.value) {
            options.append(
                el('p', tr('完整卡片读取失败，未扫描'), 'ci-warning'),
                button(tr('重试'), refresh),
            );
            return;
        }
        const data = result.value;
        const names = books.value ?? [];
        const linked = data.extensions?.world;
        const {
            wanted,
            selected: selectedBooks,
            unavailable,
        } = bookSelection(books.value, linked, saved?.books);
        const embedded = check(Boolean(data.character_book) && (saved?.embedded ?? true), update);
        embedded.disabled = !data.character_book;
        const list = el('div', '', 'ci-books');
        const choices = [
            ['avoid', tr('快速避雷'), tr('重点抽查，最多两次请求，不自动转全量。')],
            ['oneshot', tr('全量检查'), tr('一次提交全部所选材料，按标签显示结果，不补发。')],
            ['focused', tr('深度审查'), tr('逐项核对来源并复核疑点，适合修卡。耗时和用量较高。')],
        ];
        const modes = el('div', '', 'ci-modes'),
            hint = el('small');
        modes.setAttribute('role', 'group');
        modes.setAttribute('aria-label', tr('检查深度'));
        function setMode(mode) {
            ai.config.mode = mode;
            for (const b of modes.children) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
            hint.textContent = choices.find(([k]) => k === mode)[2];
        }
        for (const [key, name] of choices) {
            const b = button(name, () => setMode(key));
            b.dataset.mode = key;
            modes.append(b);
        }
        setMode(ai.config.mode ?? 'avoid');
        let current = ai.current();
        const start = button(tr('开始检查'), () => run(ai.config.mode), 'ci-primary ci-start');
        const scope = el('summary');
        const count = el('small');
        function update() {
            previous = { avatar, books: [...wanted], embedded: embedded.checked };
            remember(previous);
            scope.textContent =
                tr('世界书 · ') +
                [embedded.checked ? tr('内嵌书') : '', ...selectedBooks()].filter(Boolean).join(tr('、'));
            if (!embedded.checked && !selectedBooks().length)
                scope.textContent = tr('世界书 · 未选择（仅检查角色卡）');
            start.disabled = !current.rules.length;
            count.hidden = !start.disabled;
            count.textContent = tr('请至少选中一个包含检查规则的雷点。');
        }
        function filter(q) {
            list.replaceChildren();
            for (const name of names.filter((n) => n.toLowerCase().includes(q))) {
                list.append(
                    label(
                        (name === linked ? tr('关联 · ') : '') + name,
                        check(wanted.has(name), (v) => {
                            if (v) wanted.add(name);
                            else wanted.delete(name);
                            update();
                        }),
                    ),
                );
            }
        }
        const booksBox = el('details', '', 'ci-sources');
        booksBox.append(scope);
        if (data.character_book) booksBox.append(label(tr('包含内嵌书'), embedded));
        options.append(booksBox);
        if (unavailable) {
            options.append(
                el('p', tr('外部书目或关联书不可用，未列入本次范围'), 'ci-warning'),
                button(tr('刷新清单'), refresh),
            );
        }
        if (names.length) booksBox.append(search(tr('筛选外部书 · 可多选'), filter), list);
        else if (!data.character_book) booksBox.append(el('small', tr('暂无世界书')));
        const advanced = el('details');
        advanced.append(el('summary', tr('更多工具')), row(button(tr('导入修正卡'), ai.importCopy)));
        const connectionBox = el('div');
        const bar = ai.plans(() => {
            current = ai.current();
            update();
            extra.hidden = !current.rules.length;
            return current.policy;
        });
        options.append(bar, count, modes, hint, connectionBox);
        const pending = ai.sessions?.info();
        if (ai.sessions?.storageFailed?.())
            options.append(
                el('p', tr('浏览器存储异常，断点可能未保存或清除。请先保留此页面。'), 'ci-warning'),
            );
        if (pending) {
            const notice = el('div', '', 'ci-finding');
            notice.append(
                el(
                    'p',
                    tr('深度审查断点 · ') +
                        pending.selection.avatar +
                        ' · ' +
                        pending.verified +
                        '/' +
                        pending.total +
                        tr(' 项已核实'),
                ),
                row(
                    ...recoveryButtons(pending, (stage) => session().run('focused', true, stage), tr),
                    button(tr('清除断点'), async () => {
                        await ai.sessions.discard();
                        if (ai.sessions.storageFailed?.())
                            options.append(
                                el(
                                    'p',
                                    tr('浏览器存储异常，断点可能未保存或清除。请先保留此页面。'),
                                    'ci-warning',
                                ),
                            );
                        notice.remove();
                        start.textContent = tr('开始检查');
                    }),
                ),
            );
            if (!ai.sessions.storageFailed?.())
                notice.append(el('small', tr('断点保存在此浏览器，7 天内可继续。')));
            options.append(notice);
            start.textContent = tr('开始新检查');
        }
        options.append(start);
        if (showMoreTools) options.append(advanced);
        connection(connectionBox, ai.models, ai.config, signal);
        const session = () =>
            actions({
                root,
                reader,
                rules: current.rules,
                signal,
                back,
                revision,
                ai: { ...ai, policy: current.policy, strictness: current.strictness },
                selection: () => ({ ...previous, books: selectedBooks() }),
                unavailable,
            });
        const run = (mode) => session().run(mode);
        const extra = el('div');
        extra.append(
            row(
                button(tr('开始本地扫描'), () => run('local')),
                button(tr('查看后台关联'), () => run('deep')),
                button(tr('修正工作台'), () => session().repair()),
            ),
        );
        extra.hidden = !current.rules.length;
        advanced.append(extra);
        update();
        filter('');
    }
    refresh();
}
