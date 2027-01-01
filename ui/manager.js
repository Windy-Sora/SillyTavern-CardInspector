import { extraLabels, ruleLabel } from './tag-display.js';
import { matchesTagText, searchTags, legacyTag } from '../domain/tags.js';
import { tr } from './locale.js';
import { presetTitle } from './preset-title.js';
import { helpButton } from './help.js';
import { snapshotProfile } from '../domain/compose.js';
import { createProfile, activeRules } from '../domain/profiles.js';
import { isBuiltin, original, place, newId, uniqueName, resetLayout } from '../domain/library.js';
import { merge, pack, unpack, maxBytes } from '../domain/transfer.js';
import { editPreset } from './quick.js';
import { el, button, row, label, check, search } from './dom.js';

function download(items) {
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([pack(items)], { type: 'application/json' }));
    a.download = 'CardInspector-' + items.length + '-risks.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function resolveConflict(old, incoming) {
    if (
        confirm(
            tr('「') +
                incoming.profile.name +
                tr('」与本地「') +
                old.profile.name +
                tr('」同名或同 ID，但规则不同。覆盖本地方案？取消后可选择另存。'),
        )
    )
        return 'replace';
    return confirm(tr('另存为独立副本？取消将跳过。')) ? 'copy' : 'skip';
}

export function manageLibrary(root, initial, save, back) {
    let state = initial;
    let scroll = 0,
        expanded = false;
    const query = search(tr('搜索方案名、说明或雷点'), () => {
        scroll = 0;
        renderList();
    });
    query.setAttribute('aria-label', tr('搜索方案'));
    let list;
    function renderList() {
        const term = query.value.trim().toLowerCase();
        const matches = new Set(term ? searchTags(term).map((t) => t.id) : []);
        const own = [],
            built = [];
        state.items.forEach((item, index) => {
            const { profile, description } = item;
            const rules = activeRules(profile).filter((r) => !r.positive);
            if (
                term &&
                !rules.some(
                    (r) => matches.has(legacyTag(r.id) ?? r.id) || matchesTagText(term, extraLabels(r)),
                ) &&
                ![
                    profile.name,
                    presetTitle(item),
                    description,
                    ...(profile.waivers ?? []).map((w) => w.text),
                ].some((v) => v.toLowerCase().includes(term))
            )
                return;
            (isBuiltin(item.id) ? built : own).push(card(item, index, rules));
        });
        const group = el('details', '', 'ci-builtins');
        group.open = expanded || !!term;
        group.ontoggle = () => {
            if (group.isConnected && !term) expanded = group.open;
        };
        group.append(el('summary', tr('内置预设 · ') + built.length), ...built);
        list.replaceChildren(el('strong', tr('我的方案 · ') + own.length), ...own);
        if (!own.length)
            list.append(
                el(
                    'small',
                    term ? tr('没有匹配的自定义方案。') : tr('还没有自定义方案。可新建或保存当前组合。'),
                ),
            );
        if (built.length) list.append(group);
        list.scrollTop = scroll;
    }
    const batch = new Set();
    const status = el('small');
    status.setAttribute('role', 'status');
    const file = el('input');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.onchange = async () => {
        const source = file.files[0];
        file.value = '';
        if (!source) return;
        try {
            if (source.size > maxBytes) throw Error();
            const text = await source.text();
            if (!status.isConnected || !root.closest('dialog[open]')) return;
            const { state: next, stats } = merge(state, unpack(text), resolveConflict);
            const message =
                tr('新增 ') +
                stats.added +
                tr(' · 更新 ') +
                stats.updated +
                tr(' · 跳过重复或未接受 ') +
                stats.skipped;
            if (stats.added || stats.updated) commit(next, message);
            else status.textContent = message;
        } catch {
            status.textContent = tr('导入失败，请检查文件格式、版本、方案数量和大小（最大 4 MiB）。');
        }
    };
    function commit(next, message = tr('已保存')) {
        state = save(next);
        draw(message);
    }
    function safe(fn) {
        return () => {
            try {
                fn();
            } catch (e) {
                draw(e.message || tr('操作失败，请重试。'));
            }
        };
    }
    function edit(item) {
        editPreset(
            root,
            item,
            (updated) => {
                if (!updated.profile.name.trim()) throw Error(tr('请填写按钮名称。'));
                if (state.items.some((i) => i.id !== updated.id && i.profile.name === updated.profile.name))
                    throw Error(tr('名称已存在，请换一个名称。'));
                query.value = '';
                scroll = 0;
                commit(
                    place(state, updated),
                    tr('已保存「') +
                        updated.profile.name +
                        tr('」') +
                        (updated.visible ? tr('，可在主界面勾选。') : '。'),
                );
            },
            () => draw(),
            (entry) => download([entry]),
        );
    }
    function move(index, offset) {
        const items = state.items.slice();
        const [item] = items.splice(index, 1);
        items.splice(index + offset, 0, item);
        commit({ ...state, items });
    }
    function card(item, index, rules) {
        const { id, profile, visible } = item;
        const view = el('div', '', 'ci-library-item');
        const position = row();
        const up = button(
                tr('上移'),
                safe(() => move(index, -1)),
            ),
            down = button(
                tr('下移'),
                safe(() => move(index, 1)),
            );
        up.disabled = index === 0;
        down.disabled = index === state.items.length - 1;
        const actions = el('details');
        const toggle = check(visible, (v) => safe(() => commit(place(state, { ...item, visible: v })))());
        const name = label(presetTitle(item), toggle);
        name.title = item.description;
        const pick = check(batch.has(id), (v) => {
            if (v) batch.add(id);
            else batch.delete(id);
            updateBatch();
        });
        pick.setAttribute('aria-label', tr('选择导出 ') + profile.name);
        position.append(
            name,
            button(tr('编辑'), () => edit(item)),
            label(tr('导出'), pick),
        );
        view.append(position);
        const detail = el(
            'small',
            rules.length +
                tr(' 项雷点') +
                (profile.waivers?.length ? ' · ' + profile.waivers.length + tr(' 条豁免') : ''),
        );
        actions.append();
        view.append(detail);
        actions.append(
            el('summary', tr('查看详情与更多操作')),
            el('small', [item.description, rules.map(ruleLabel).join(tr('、'))].filter(Boolean).join(' · ')),
            row(
                up,
                down,
                button(tr('复制'), () =>
                    edit({
                        ...structuredClone(item),
                        id: newId(),
                        visible: true,
                        profile: {
                            ...profile,
                            name: uniqueName(state.items, profile.name.slice(0, 72) + tr(' 副本')),
                        },
                    }),
                ),
                button(
                    tr('导出此项'),
                    safe(() => download([item])),
                ),
                ...(isBuiltin(id)
                    ? [
                          button(
                              tr('恢复原版'),
                              safe(() => {
                                  if (confirm(tr('恢复这个按钮的原始名称和规则？')))
                                      commit(place(state, { ...original(id), visible }));
                              }),
                          ),
                      ]
                    : []),
            ),
        );
        if (!isBuiltin(id))
            position.insertBefore(
                button(
                    tr('删除'),
                    safe(() => {
                        if (!confirm(tr('删除「') + profile.name + tr('」？'))) return;
                        const next = {
                            ...state,
                            items: state.items.filter((i) => i.id !== id),
                            selected: state.selected.filter((key) => key !== id),
                        };
                        batch.delete(id);
                        commit(next);
                    }),
                ),
                position.lastChild,
            );
        view.append(actions);
        return view;
    }
    let all;
    const exportButton = button(
        '',
        safe(() => download(state.items.filter((i) => batch.has(i.id)))),
    );
    function updateBatch() {
        exportButton.textContent = tr('导出所选 (') + batch.size + ')';
        exportButton.disabled = !batch.size;
        all.textContent = batch.size === state.items.length ? tr('取消全选') : tr('全选导出');
    }
    function draw(message = '') {
        list = el('div', '', 'ci-library');
        list.onscroll = () => {
            if (list.isConnected) scroll = list.scrollTop;
        };
        status.textContent = message;
        all = button(tr('全选导出'), () => {
            if (batch.size === state.items.length) batch.clear();
            else state.items.forEach((i) => batch.add(i.id));
            draw();
        });
        updateBatch();
        renderList();
        root.replaceChildren(
            row(
                el('strong', tr('管理雷点按钮')),
                helpButton('plans'),
                button(tr('完成'), back, 'ci-primary'),
            ),
            row(
                button(tr('＋ 新建方案'), () =>
                    edit({ id: newId(), profile: createProfile('', 4), description: '', visible: true }),
                ),
                button(
                    tr('保存当前组合'),
                    safe(() =>
                        edit({
                            id: newId(),
                            profile: snapshotProfile(state, uniqueName(state.items, tr('我的组合'))),
                            description: '',
                            visible: true,
                        }),
                    ),
                ),
                button(tr('导入'), () => file.click()),
                all,
                exportButton,
            ),
            el('small', tr('左侧勾选决定是否显示在主界面。右侧勾选用于批量导出。')),
            status,
            query,
            list,
            row(
                button(
                    tr('恢复默认布局'),
                    safe(() => {
                        if (confirm(tr('恢复默认排列和选择，隐藏自定义按钮并重置全局豁免？')))
                            commit(resetLayout(state));
                    }),
                ),
            ),
        );
        list.scrollTop = scroll;
    }
    draw();
    root.closest('.ci-main-scroll, dialog')?.scrollTo(0, 0);
}
