import { openImport } from './import-copy.js';
import { el, button, row, check, label, select } from './dom.js';
import { location, showDeep } from './deep.js';

const modes = {
    disable: '停用，保留原文',
    clear: '清空正文与关键词并停用',
    ruby: 'RUBY 空预设',
    scripts: '移除脚本配置',
    detach: '解除绑定',
    text: '文字替换',
};
export function showWorkbench(root, session, download, back, signal, importer) {
    const at = location(session.original);
    let filter = 'all',
        page = 0;
    const title = (t) =>
        [
            t.label,
            t.fragment && at(t.fragment),
            t.type === 'text' ? '[' + t.start + ', ' + t.end + ')' : '',
            t.prompt ? 'RUBY 提示' : t.linked ? 'RUBY 参考' : '',
        ]
            .filter(Boolean)
            .join(' · ');
    function draw() {
        const choices = [...session.targets].filter(
            ([id, t]) =>
                filter === 'all' ||
                filter === t.type ||
                (filter === 'selected' && session.get(id)) ||
                (filter === 'linked' && t.linked),
        );
        const selector = select(
            [
                ['all', '全部建议'],
                ['entry', '世界书条目'],
                ['linked', 'RUBY 引用'],
                ['text', '局部替换'],
                ['selected', '已选'],
            ],
            filter,
            (v) => {
                filter = v;
                page = 0;
                draw();
            },
        );
        const status = el('small');
        const update = () => {
            status.textContent = '已选 ' + session.size + ' 项 · 不改变原件';
        };
        update();
        const error = el('p', '', 'ci-warning');
        const preview = button(
            '预览并复扫',
            async () => {
                preview.disabled = true;
                try {
                    const result = await session.preview();
                    if (!signal.aborted && preview.isConnected) display(result);
                } catch (e) {
                    error.textContent = e.message;
                } finally {
                    preview.disabled = false;
                }
            },
            'ci-primary',
        );
        root.replaceChildren(
            row(el('h3', '修正工作台'), button('返回选材', back)),
            el(
                'small',
                '仅编辑副本。默认忽略所有项。文件会保留未选内容和未知扩展。清空条目保留 UID，可能影响其他引用。原书和旧聊天不会改变。',
            ),
            row(
                selector,
                button('撤销一步', () => {
                    session.undo();
                    draw();
                }),
                preview,
            ),
            status,
            error,
        );
        if (session.isolationCount)
            root.append(
                button('选中后台隔离项 · ' + session.isolationCount, () => {
                    session.isolate();
                    filter = 'selected';
                    page = 0;
                    draw();
                }),
                el(
                    'small',
                    '仅加入草稿。包括全部匹配的提示候选、空预设、正则和助手配置、主书解绑。重名候选请逐项核对。',
                ),
            );
        page = Math.min(page, Math.max(0, Math.ceil(choices.length / 15) - 1));
        for (const [id, t] of choices.slice(page * 15, page * 15 + 15)) {
            const box = el('section'),
                action = session.get(id);
            const change = (value) => {
                session.set(id, value);
                update();
            };
            if (t.type === 'entry') {
                box.append(
                    row(
                        el('span', title(t)),
                        select(
                            [
                                ['', '忽略'],
                                ['disable', '停用'],
                                ['clear', '清空并停用'],
                            ],
                            action?.mode ?? '',
                            (mode) => change(mode ? { mode } : null),
                        ),
                    ),
                );
            } else if (t.type === 'text') {
                const input = el('input');
                input.placeholder = '粘贴替换文字 · 空白表示删除';
                input.value = action?.value ?? '';
                input.disabled = !action;
                const toggle = check(!!action, (v) => {
                    input.disabled = !v;
                    change(v ? { value: input.value } : null);
                });
                input.onchange = () => {
                    if (toggle.checked) change({ value: input.value });
                };
                box.append(label(title(t), toggle), input);
            } else
                box.append(
                    label(
                        title(t),
                        check(!!action, (v) => change(v ? {} : null)),
                    ),
                );
            root.append(box);
        }
        if (choices.length > 15)
            root.append(
                row(
                    button('上一页', () => {
                        page = Math.max(0, page - 1);
                        draw();
                    }),
                    el('small', page + 1 + ' / ' + Math.ceil(choices.length / 15)),
                    button('下一页', () => {
                        page++;
                        draw();
                    }),
                ),
            );
    }
    function display(result) {
        const { report, warnings, names, diff } = result;
        const count = (r) => r.deep.ruby.tasks.filter((t) => t.enabled).length;
        const message = el('p', '', 'ci-warning');
        root.replaceChildren(
            row(
                el('h3', '副本预览'),
                button('继续修改', draw),
                button('查看过滤报告', () => showDeep(root, report, () => display(result))),
            ),
            el(
                'p',
                '线索 ' +
                    session.original.hits.length +
                    ' → ' +
                    report.hits.length +
                    ' · 启用任务 ' +
                    count(session.original) +
                    ' → ' +
                    count(report),
            ),
            el('small', '仅统计选定来源和规则。导出前重新比对服务器版本。请作为新卡导入并使用新聊天。'),
            el('p', warnings.join(' · '), 'ci-warning'),
            message,
        );
        root.append(
            button('在酒馆创建副本', () => openImport(root, importer, result.importSource), 'ci-primary'),
        );
        for (const [i, name] of names.entries())
            root.append(
                button('下载 ' + name, async () => {
                    try {
                        const file = await result.exportFile(i);
                        if (!signal.aborted && message.isConnected) download(file);
                    } catch {
                        message.textContent = '来源已变化或无法复核，导出已阻止。请返回选材重新读取。';
                    }
                }),
            );
        for (const d of diff) {
            const item = el('section');
            item.append(
                el('div', title(session.targets.get(d.id))),
                el(
                    'small',
                    modes[d.mode] +
                        (d.mode === 'text' ? ' · ' + d.oldSize + ' → ' + d.newSize + ' 字符' : ''),
                ),
            );
            if (d.mode === 'text') item.append(el('div', '新值 · ' + (session.get(d.id).value || '已删除')));
            root.append(item);
        }
    }
    draw();
}
