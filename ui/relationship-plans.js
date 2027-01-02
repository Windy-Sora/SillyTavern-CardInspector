import { guideSwitch, guides } from './guide-setting.js';
import { filterGuide, exceptionText } from './filter-guide.js';
import { bindGuide, openGuide } from './tag-guide.js';
import { tr } from './locale.js';
import { presetTitle } from './preset-title.js';
import { editRanges } from './dimensions.js';
import { editWaivers } from './waivers.js';
import { selectableAllowances as allowances } from '../domain/policy.js';
import { activeRules } from '../domain/profiles.js';
import { compose } from '../domain/compose.js';
import { resetLayout, place } from '../domain/library.js';
import { button, el, row, check, label } from './dom.js';

function riskButton(getItem, toggle) {
    const item = getItem();
    const b = button(presetTitle(item), toggle);
    b.dataset.risk = item.id;
    if (guides.enabled()) bindGuide(b, () => filterGuide(null, getItem()));
    return b;
}

export function riskBar(get, save, manage, refresh) {
    const section = el('section', '', 'ci-relationship');
    const picker = el('details', '', 'ci-risk-picker');
    picker.open = true;
    const heading = el('summary');
    const countLabel = el('strong');
    const preview = el('span');
    heading.append(countLabel, preview);
    const grid = el('div', '', 'ci-plans');
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', tr('不能接受的内容，可多选'));
    const prefs = el('details', '', 'ci-exceptions');
    const title = el('summary');
    prefs.append(title);
    const checks = new Map();
    for (const [key, name] of Object.entries(allowances)) {
        const control = check(false, (v) =>
            change({ ...get(), overrides: { ...get().overrides, [key]: v } }),
        );
        checks.set(key, control);
        const line = label(tr(name), control);
        const hint = el('small', exceptionText(key), 'ci-exception-hint');
        prefs.append(line, hint);
    }
    const rangeButton = button(tr('检查范围'), () => {
        const state = get();
        const items = state.items.filter((i) => state.selected.includes(i.id));
        editRanges(section, items, (draft) => {
            const changes = new Map(draft.map((i) => [i.id, i]));
            save({ ...state, items: state.items.map((i) => changes.get(i.id) ?? i) });
            sync(refresh());
        });
    });
    const custom = button(tr('自定义豁免'), () => {
        const state = get();
        const rank = (i) => Number(!!i.profile.waivers?.length) * 2 + Number(state.selected.includes(i.id));
        const ordered = state.items.slice().sort((a, b) => rank(b) - rank(a));
        editWaivers(section, ordered, (item, waivers) => {
            save(place(state, { ...item, profile: { ...item.profile, waivers } }));
            sync(refresh());
        });
    });
    prefs.append(
        el('small', tr('仅豁免符合条件的情形。出轨和第三者介入仍会检查。这里的修改对所有组合生效。')),
        row(
            custom,
            button(tr('跟随方案设置'), () => change({ ...get(), overrides: {} })),
        ),
    );
    const note = el('small');
    note.setAttribute('role', 'status');
    const standard = button(tr('我的筛选标准'), () => openGuide(standard, filterGuide(get())), 'ci-standard');
    const settings = el('div', '', 'ci-guide-settings');
    settings.append(
        guideSwitch(() => {
            const y = grid.scrollTop;
            render();
            grid.scrollTop = y;
            sync(compose(get()).policy);
        }),
        standard,
    );
    function sync(policy) {
        const { selected, overrides, items } = get();
        const names = items.filter((item) => selected.includes(item.id)).map((item) => presetTitle(item));
        countLabel.textContent = selected.length
            ? tr('雷点 · 已选 {count}', { count: selected.length })
            : tr('选择雷点');
        preview.textContent = names.join(tr('、')) || tr('点击展开，可多选');
        heading.title = preview.textContent;
        for (const b of grid.children)
            b.setAttribute('aria-pressed', String(selected.includes(b.dataset.risk)));
        for (const [key, input] of checks) input.checked = policy[key];
        const count = get()
            .items.filter((i) => selected.includes(i.id))
            .reduce(
                (n, i) =>
                    n +
                    (i.profile.waivers ?? []).filter(
                        (w) =>
                            w.enabled && activeRules(i.profile).some((r) => !r.positive && r.id === w.rule),
                    ).length,
                0,
            );
        custom.textContent = tr('自定义豁免') + (count ? tr(' · 生效 ') + count + tr(' 条') : '');
        const n = Object.values(policy).filter(Boolean).length + count;
        title.textContent =
            tr('玩家偏好与豁免条件') +
            (n ? tr(' · 已启用 ') + n + tr(' 项') : '') +
            (Object.keys(overrides).length ? tr(' · 已调整') : '');
        const { rules } = compose(get());
        const limited = rules.filter((r) => r.ranges).length;
        rangeButton.disabled = !selected.length;
        rangeButton.textContent = limited ? tr('检查范围 · ') + limited + tr(' 项已限定') : tr('检查范围');
        const on = guides.enabled();
        note.hidden = standard.hidden = !on;
        for (const hint of prefs.querySelectorAll('.ci-exception-hint')) hint.hidden = !on;
        note.textContent = on ? tr('悬停预览，长按、右键或 F2 查看说明') : '';
    }
    function change(next, layout = false) {
        try {
            save(next);
            if (layout) render();
            sync(refresh());
        } catch {
            sync(compose(get()).policy);
            note.hidden = false;
            note.textContent = tr('无法保存，请重试。');
        }
    }
    function render() {
        grid.replaceChildren();

        for (const item of get().items.filter((i) => i.visible)) {
            grid.append(
                riskButton(
                    () => get().items.find((i) => i.id === item.id) ?? item,
                    () => {
                        const state = get(),
                            ids = new Set(state.selected);
                        if (!ids.delete(item.id)) ids.add(item.id);
                        change({ ...state, selected: [...ids] });
                    },
                ),
            );
        }
    }
    const reset = button(tr('恢复默认'), () => {
        if (confirm(tr('恢复默认排列、勾选和豁免设置？自定义按钮会隐藏，编辑过的规则会保留。')))
            change(resetLayout(get()), true);
    });
    const tools = el('details', '', 'ci-filter-tools');
    tools.append(
        el('summary', tr('管理雷点')),
        button(tr('＋ 自定义与管理雷点'), manage, 'ci-manage'),
        row(rangeButton, reset),
    );
    picker.append(heading, grid, note);
    section.append(picker, settings, tools, prefs);
    render();
    sync(compose(get()).policy);
    return section;
}
