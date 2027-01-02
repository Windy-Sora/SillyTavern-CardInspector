import { quickGrant, batchMemory } from '../app/scan-session.js';
import { grantNotice } from './trust.js';
import { runStatus } from './run-status.js';
import { cardChoices } from '../domain/card-choices.js';
import { modeEstimate } from './mode-estimate.js';
import { cardPicker } from './card-picker.js';
import { sessionHistory } from './session-history.js';
import { openSpecialists } from './specialists.js';
import { recoveryButtons } from './recovery-controls.js';
import { interfaceLocale, languageChoice, setLanguage, tr } from './locale.js';
import { helpButton } from './help.js';
import { bookPicker } from './book-picker.js';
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
import { button, el, row, select } from './dom.js';

const showMoreTools = false;

export function openPanel({
    initialAvatar,
    accountStorage,
    historyStorage,
    specialists,
    sessions,
    reader,
    settings,
    models,
    revisionReader,
    download,
    importer,
}) {
    const dialog = el('dialog', '', 'ci-panel ci-main');
    const body = el('div', '', 'ci-main-scroll');
    const header = el('header');
    const content = el('div');
    let state, selected, job;
    const inspect = inspection();
    const cache = checkpoints();
    const pending = sessions?.info();
    selected = initialAvatar ? { avatar: initialAvatar } : pending?.selection;
    const config = { choice: null, model: defaults.model, mode: pending ? 'focused' : 'avoid' };
    const resolve = () => models.resolve(config.choice, config.model);
    const close = () => (task.active ? task.minimize() : dialog.close());
    const choices = cardChoices(accountStorage);
    const history = sessionHistory(historyStorage);
    const tabs = el('nav', '', 'ci-tabs');
    const dock = el('div', '', 'ci-dock');
    const drafts = new Map();
    const task = runStatus(dialog, header, tabs, dock);
    const trust = quickGrant();
    const batches = batchMemory();
    dialog.restoreInspector = task.restore;
    let tab = 'basic',
        specialistSelection;
    body.append(content);
    function chrome() {
        dialog.lang = interfaceLocale();
        const language = select(
            [
                ['auto', tr('跟随酒馆')],
                ['zh', '简体中文'],
                ['en', 'English'],
            ],
            languageChoice(),
            (value) => {
                setLanguage(value);
                const entry = document.getElementById('card-inspector-open');
                if (entry) entry.textContent = tr('角色卡避雷 · CardInspector');
                draw();
                header.querySelector('select').focus();
            },
        );
        language.setAttribute('aria-label', '语言 / Language');
        const switcher = el('label', '🌐', 'ci-language');
        switcher.title = '语言 / Language';
        switcher.append(language);
        const help = helpButton();
        help.textContent = '?';
        const closeButton = button('×', close);
        closeButton.setAttribute('aria-label', tr('关闭'));
        closeButton.title = tr('关闭');
        header.className = 'ci-top';
        header.replaceChildren(el('strong', 'CardInspector'), switcher, help, closeButton);
        tabs.replaceChildren();
        for (const [key, title] of [
            ['basic', '基础检查'],
            ['special', '专项审查'],
            ['history', '检查记录'],
        ]) {
            const b = button(tr(title), () => {
                if (tab !== key) {
                    tab = key;
                    draw();
                    tabs.querySelector('[aria-pressed=true]').focus();
                }
            });
            b.setAttribute('aria-pressed', String(tab === key));
            b.dataset.page = key;
            tabs.append(b);
        }
    }
    dialog.append(header, tabs, body, dock);
    document.body.append(dialog);
    dialog.onclose = () => {
        if (task.onClose()) return;
        trust.clear();
        batches.clear();
        job?.abort();
        cache.clear();
        dialog.remove();
    };
    chrome();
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
        dock.replaceChildren();
        body.scrollTop = 0;
        chrome();
        if (tab === 'history') return history.show(content);
        if (tab === 'special') {
            const cards = reader.cards();
            const current =
                cards.find((c) => c.id === specialistSelection?.avatar) ??
                cards.find((c) => c.id === selected?.avatar) ??
                cards.find((c) => c.current) ??
                cards[0];
            if (!current) {
                content.append(el('p', tr('没有可用角色卡'), 'ci-card-title'));
                return;
            }
            const selection =
                specialistSelection?.avatar === current.id
                    ? specialistSelection
                    : selected?.avatar === current.id
                      ? selected
                      : { avatar: current.id };
            const connectionBox = el('div');
            dock.append(connectionBox);
            connection(connectionBox, models, config, job.signal);
            return openSpecialists({
                task,
                root: content,
                store: specialists,
                back: () => {
                    tab = 'basic';
                    draw();
                },
                signal: job.signal,
                resolve,
                reader: revisionReader ?? reader,
                catalog: reader,
                selection,
                choices,
                drafts,
                history,
                remember: (value) => {
                    specialistSelection = value;
                },
            });
        }
        if (edit) return manageLibrary(content, state, save, () => draw());
        choose({
            root: content,
            reader,
            previous: selected,
            dock,
            choices,
            signal: job.signal,
            remember: (value) => {
                selected = value;
            },
            back: () => draw(),

            revision: { revisionReader, download, importer },
            ai: {
                task,
                trust,
                batches,
                history,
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

function choose({ root, reader, previous, signal, remember, back, revision, ai, dock, choices }) {
    const cards = reader.cards();
    if (!cards.length) {
        root.append(el('p', tr('没有可用角色卡'), 'ci-card-title'));
        return;
    }
    const current = cards.find((c) => c.id === previous?.avatar) ?? cards.find((c) => c.current) ?? cards[0];
    const picker = cardPicker(cards, current, choices, refresh, signal);
    const options = el('div');
    root.append(picker.root, options);
    let sequence = 0,
        preview;
    signal.addEventListener('abort', () => preview?.cancel(), { once: true });
    async function refresh() {
        preview?.cancel();
        preview = null;
        dock.replaceChildren();
        const token = ++sequence;
        const avatar = picker.value;
        const saved = previous?.avatar === avatar && previous.books ? previous : null;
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
        const modeChoices = [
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
            hint.textContent = modeChoices.find(([k]) => k === mode)[2];
        }
        for (const [key, name] of modeChoices) {
            const b = button(name, () => setMode(key));
            b.dataset.mode = key;
            modes.append(b);
        }
        setMode(ai.config.mode ?? 'avoid');
        let current = ai.current();
        const start = button(tr('开始检查'), () => run(ai.config.mode), 'ci-primary ci-start');
        const count = el('small');
        const selection = () => ({ ...previous, books: selectedBooks() });
        const local = { card: async () => data, book: (id, signal) => reader.book(id, signal) };
        function estimate() {
            preview?.schedule(local, selection(), current.rules, unavailable);
        }
        function update() {
            estimate();
            start.disabled = !current.rules.length;
            count.hidden = !start.disabled;
            count.textContent = tr('基础检查需选择雷点，专项审查可独立使用。');
        }
        const { selectedBooks, unavailable } = bookPicker({
            data,
            catalog: books.value,
            saved: saved ?? choices.get(avatar, data.extensions?.world),
            onEdit: (next) => choices.set(avatar, data.extensions?.world, next),
            reset: () => {
                choices.set(avatar, null, null);
                previous = null;
                refresh();
            },
            options,
            refresh,
            change: (next) => {
                previous = { avatar, ...next };
                remember(previous);
                estimate();
            },
        });
        const advanced = el('details');
        advanced.append(el('summary', tr('更多工具')), row(button(tr('导入修正卡'), ai.importCopy)));
        const connectionBox = el('div');
        const bar = ai.plans(() => {
            current = ai.current();
            update();
            extra.hidden = !current.rules.length;
            return current.policy;
        });
        hint.className = 'ci-mode-hint';
        preview = modeEstimate(modes);
        options.append(bar, count, modes, preview.note, hint, grantNotice(ai.trust));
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
        dock.append(connectionBox, start);
        if (showMoreTools) options.append(advanced);
        connection(connectionBox, ai.models, ai.config, signal);
        const session = () => {
            preview?.cancel();
            dock.replaceChildren();
            return actions({
                root,
                reader,
                rules: current.rules,
                signal,
                back,
                revision,
                ai: { ...ai, policy: current.policy, strictness: current.strictness },
                selection,
                unavailable,
            });
        };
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
    }
    refresh();
}
