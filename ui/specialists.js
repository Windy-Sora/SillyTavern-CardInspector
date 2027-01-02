import { specialistSources } from './specialist-sources.js';
import { el, button, row, label, search, check, select } from './dom.js';
import { builtins } from '../domain/specialist-templates.js';
import { tr, interfaceLocale } from './locale.js';
import {
    definition,
    defaults,
    limits,
    readLibrary,
    saveItem,
    availableName,
    searchItems,
    SpecialistError,
} from '../domain/specialists.js';
import { importItems, exportItems, stageImport, byteLimit } from '../domain/specialist-transfer.js';
import { reviewSpecialist, showDefinition } from './specialist-report.js';

const message = (e) => (e instanceof SpecialistError ? tr(e.message) : tr('无法保存，请重试。'));
function download(items) {
    const a = el('a');
    a.download = 'CardInspector-' + items.length + '-specialists.json';
    a.href = URL.createObjectURL(new Blob([exportItems(items)], { type: 'application/json' }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function edit(root, initial, save, back) {
    const form = el('div', '', 'ci-editor ci-specialist-editor');
    const fields = {};
    function field(key, title, placeholder, lines = 0) {
        const control = el(lines ? 'textarea' : 'input');
        control.value = initial[key] ?? '';
        control.maxLength = limits[key];
        control.placeholder = placeholder;
        if (lines) control.rows = lines;
        const caption = el('label', title);
        caption.append(control);
        form.append(caption);
        fields[key] = control;
    }
    field('name', tr('专项名称 *'), tr('例如：角色感情史'));
    field('description', tr('简介'), tr('例如：按人物整理过往关系'));
    field(
        'instruction',
        tr('审查要求 *'),
        tr('按角色梳理曾经的恋情、时间和对象。没有依据的部分标为未说明。'),
        6,
    );
    field('output', tr('报告格式要求'), tr('例如：先写结论，再按时间顺序列出表格。'), 3);
    field('author', tr('作者'), tr('可选'));
    const opt = initial.options ?? defaults;
    const settings = el('details', '', 'ci-exceptions');
    const tokens = el('input');
    tokens.type = 'number';
    tokens.min = '256';
    tokens.max = '32768';
    tokens.value = String(opt.maxOutputTokens);
    const lang = select(
        [
            ['auto', tr('跟随报告语言')],
            ['zh', '简体中文'],
            ['en', 'English'],
        ],
        opt.language,
    );
    const citations = check(opt.citations, () => {}),
        collapsed = check(opt.collapsed, () => {});
    settings.append(
        el('summary', tr('输出设置')),
        label(tr('要求标注材料编号'), citations),
        label(tr('默认折叠'), collapsed),
        label(tr('输出 Token 上限'), tokens),
        label(tr('报告语言'), lang),
    );
    const error = el('p', '', 'ci-warning');
    function submit() {
        try {
            const raw = Object.fromEntries(Object.entries(fields).map(([k, c]) => [k, c.value]));
            save(
                definition({
                    ...raw,
                    options: {
                        citations: citations.checked,
                        collapsed: collapsed.checked,
                        language: lang.value,
                        maxOutputTokens: tokens.valueAsNumber,
                    },
                }),
            );
        } catch (e) {
            error.textContent = message(e);
            settings.open = true;
        }
    }
    form.append(settings, error, row(button(tr('保存专项'), submit, 'ci-primary'), button(tr('取消'), back)));
    root.replaceChildren(form);
    fields.name.focus();
}

function preview(root, items, values, commit, menu) {
    const choices = [];
    const list = el('div');
    const error = el('p', '', 'ci-warning');
    const confirm = button(
        tr('确认导入'),
        () => {
            try {
                const staged = stageImport(items, values, choices);
                if (!staged.full && staged.items !== items) commit(staged.items);
            } catch (e) {
                error.textContent = message(e);
            }
        },
        'ci-primary',
    );
    function draw() {
        list.replaceChildren();
        error.textContent = '';
        const stage = stageImport(items, values, choices);
        confirm.disabled = stage.full || stage.items === items;
        if (stage.full) error.textContent = tr('专项列表已满。');
        stage.rows.forEach((r, i) => {
            const card = el('article', '', 'ci-finding');
            card.append(showDefinition(values[i]));
            if (r.action === 'duplicate') card.append(el('p', tr('内容重复，跳过 · ') + r.name));
            else {
                const actions = [
                    ['skip', tr('跳过')],
                    [r.conflict ? 'rename' : 'add', r.conflict ? tr('另存为新专项') : tr('新增')],
                ];
                if (r.replaceable || (r.conflict && items.includes(r.conflict)))
                    actions.push(['replace', tr('覆盖同名专项')]);
                if (r.action === 'full') actions.push(['full', tr('专项列表已满。')]);
                card.append(
                    select(actions, r.action, (v) => {
                        choices[i] = v;
                        draw();
                    }),
                );
                if (r.action === 'rename') card.append(el('small', r.name));
            }
            list.append(card);
        });
    }
    draw();
    root.replaceChildren(
        el('h3', tr('导入预览')),
        el('p', tr('请先检查完整提示词。导入仅保存配置，不会自动运行。')),
        list,
        error,
        row(confirm, button(tr('取消'), menu)),
    );
}
export function openSpecialists(context) {
    const { root, store, back, signal } = context;
    let items,
        query = '';
    const checked = new Set();
    try {
        items = readLibrary(store?.load());
    } catch {
        root.replaceChildren(
            el('p', tr('专项配置损坏或版本过新，未覆盖。'), 'ci-warning'),
            button(tr('返回主界面'), back),
        );
        return;
    }
    const sources = specialistSources(context);
    function runButton(value, primary) {
        const run = button(
            tr('运行'),
            () => {
                const selection = sources.selection();
                if (selection) reviewSpecialist({ ...context, selection }, value, menu);
            },
            primary ? 'ci-primary ci-specialist-run' : 'ci-specialist-run',
        );
        run.disabled = !sources.selection();
        return run;
    }
    function commit(next) {
        if (signal.aborted) return;
        const validated = readLibrary({ version: 1, items: next });
        store.save({ version: 1, items: validated });
        items = validated;
        checked.clear();
        query = '';
        menu();
    }
    function menu() {
        if (signal.aborted) return;
        const error = el('p', '', 'ci-warning');
        const file = el('input');
        file.type = 'file';
        file.accept = '.json,application/json';
        file.hidden = true;
        file.onchange = async () => {
            const source = file.files[0];
            if (!source) return;
            file.value = '';
            try {
                if (source.size > byteLimit) throw new SpecialistError('文件超过 2 MiB，请分批导出。');
                const values = importItems(await source.text());
                if (!signal.aborted && root.contains(file)) preview(root, items, values, commit, menu);
            } catch (e) {
                error.textContent = message(e);
            }
        };
        function exportSelected(values) {
            try {
                download(values);
            } catch (e) {
                error.textContent = message(e);
            }
        }
        function sharingActions(value) {
            const copy = button(tr('复制为草稿'), () =>
                edit(
                    root,
                    { ...value, name: availableName(items, value.name) },
                    (draft) => commit(saveItem(items, draft)),
                    menu,
                ),
            );
            return [copy, button(tr('导出'), () => exportSelected([{ value }]))];
        }
        function entry(value, personal, actions) {
            const card = el('article', '', 'ci-analysis-entry');
            const more = el('details');
            const heading = el('summary', value.name);
            const subtitle = personal && [value.author, value.description].filter(Boolean).join(' · ');
            if (subtitle) heading.append(el('small', subtitle));
            more.append(heading, showDefinition(value), row(...actions));
            const run = runButton(value, personal);
            run.setAttribute('aria-label', tr('运行') + ' · ' + value.name);
            card.append(more, run);
            return card;
        }
        const templates = el('details', '', 'ci-templates');
        templates.open = true;
        templates.append(el('summary', tr('内置专项')));
        for (const { value } of builtins(interfaceLocale()))
            templates.append(entry(value, false, sharingActions(value)));

        let selecting = false;
        const personal = el('section', '', 'ci-personal');
        const header = el('div', '', 'ci-analysis-head');
        const title = el('h3', tr('我的专项'));
        title.append(el('small', String(items.length)));
        const create = button(
            tr('＋ 新建专项'),
            () => edit(root, {}, (draft) => commit(saveItem(items, draft)), menu),
            'ci-primary',
        );
        const load = button(tr('导入专项'), () => file.click());
        const batch = button('', () => exportSelected(items.filter((i) => checked.has(i.id))), 'ci-primary');
        const manage = button(tr('批量导出'), () => {
            selecting = !selecting;
            checked.clear();
            manage.textContent = selecting ? tr('取消') : tr('批量导出');
            toolbar.replaceChildren(...(selecting ? [manage, batch] : normal));
            draw();
            manage.focus();
        });
        const normal = [create, load, ...(items.length > 1 ? [manage] : [])];
        const toolbar = el('div', '', 'ci-analysis-tools');
        toolbar.append(...normal);
        header.append(title, toolbar);
        function sync() {
            batch.disabled = !checked.size;
            batch.textContent = tr('导出所选') + ' (' + checked.size + ')';
        }
        const list = el('div', '', 'ci-analysis-list');
        const input = search(tr('搜索名称、作者或审查要求'), (q) => {
            query = q;
            draw();
        });
        input.value = query;
        input.className = 'ci-wide';
        function draw() {
            list.replaceChildren();
            sync();
            const matches = searchItems(items, query);
            if (!matches.length)
                list.append(
                    el(
                        'p',
                        items.length
                            ? tr('没有匹配的专项。')
                            : tr('还没有专项。新建一个问题，或导入别人分享的 JSON。'),
                    ),
                );
            for (const { id, value } of matches) {
                if (selecting) {
                    const toggle = check(checked.has(id), (v) => {
                        if (v) checked.add(id);
                        else checked.delete(id);
                        sync();
                    });
                    list.append(label(value.name, toggle));
                    continue;
                }
                const modify = button(tr('编辑'), () =>
                    edit(root, value, (draft) => commit(saveItem(items, draft, id)), menu),
                );
                const remove = button(tr('删除'), () => {
                    if (!confirm(tr('确定删除此专项？') + ' ' + value.name)) return;
                    try {
                        commit(items.filter((i) => i.id !== id));
                    } catch (e) {
                        error.textContent = message(e);
                    }
                });
                list.append(entry(value, true, [modify, ...sharingActions(value), remove]));
            }
        }
        personal.append(header, file, ...(items.length >= 5 ? [input] : []), error, list);
        root.replaceChildren(sources.root, personal, templates);
        draw();
        root.closest('.ci-main-scroll')?.scrollTo(0, 0);
    }
    menu();
}
