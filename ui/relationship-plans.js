import { editRanges } from './dimensions.js';
import { editWaivers } from './waivers.js';
import { selectableAllowances as allowances } from '../domain/policy.js';
import { activeRules } from '../domain/profiles.js';
import { compose } from '../domain/compose.js';
import { resetLayout, place } from '../domain/library.js';
import { button, el, row, check, label } from './dom.js';

function riskButton(item, toggle) {
    const b = button(item.profile.name, toggle);
    b.dataset.risk = item.id;
    const rules = activeRules(item.profile)
        .filter((r) => !r.positive)
        .map((r) => r.label);
    b.title = [item.description, rules.join('、')].filter(Boolean).join('\n');
    let timer,
        held = false;
    const clear = () => clearTimeout(timer);
    const explain = () => {
        clear();
        alert(b.title || '尚未设置雷点');
    };
    b.oncontextmenu = (e) => {
        e.preventDefault();
        if (!held) explain();
    };
    b.onpointerdown = (e) => {
        held = false;
        if (e.button === 0)
            timer = setTimeout(() => {
                held = true;
                explain();
            }, 550);
    };
    b.onpointercancel = b.onpointerleave = b.onpointerup = clear;
    b.onclick = (e) => {
        if (!held || e.detail === 0) toggle();
        held = false;
    };
    return b;
}

export function riskBar(get, save, manage, refresh) {
    const section = el('section', '', 'ci-relationship');
    const grid = el('div', '', 'ci-plans');
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', '不能接受的内容，可多选');
    const prefs = el('details', '', 'ci-exceptions');
    const title = el('summary');
    prefs.append(title);
    const checks = new Map();
    for (const [key, name] of Object.entries(allowances)) {
        const control = check(false, (v) =>
            change({ ...get(), overrides: { ...get().overrides, [key]: v } }),
        );
        checks.set(key, control);
        prefs.append(label(name, control));
    }
    const rangeButton = button('检查范围', () => {
        const state = get();
        const items = state.items.filter((i) => state.selected.includes(i.id));
        editRanges(section, items, (draft) => {
            const changes = new Map(draft.map((i) => [i.id, i]));
            save({ ...state, items: state.items.map((i) => changes.get(i.id) ?? i) });
            sync(refresh());
        });
    });
    const custom = button('自定义豁免', () => {
        const state = get();
        const rank = (i) => Number(!!i.profile.waivers?.length) * 2 + Number(state.selected.includes(i.id));
        const ordered = state.items.slice().sort((a, b) => rank(b) - rank(a));
        editWaivers(section, ordered, (item, waivers) => {
            save(place(state, { ...item, profile: { ...item.profile, waivers } }));
            sync(refresh());
        });
    });
    prefs.append(
        el('small', '仅豁免符合条件的情形。出轨和第三者介入仍会检查。这里的修改对所有组合生效。'),
        row(
            custom,
            button('跟随方案设置', () => change({ ...get(), overrides: {} })),
        ),
    );
    const note = el('small');
    note.setAttribute('role', 'status');
    function sync(policy) {
        const { selected, overrides } = get();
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
        custom.textContent = '自定义豁免' + (count ? ' · 生效 ' + count + ' 条' : '');
        const n = Object.values(policy).filter(Boolean).length + count;
        title.textContent =
            '玩家偏好与豁免条件' +
            (n ? ' · 已启用 ' + n + ' 项' : '') +
            (Object.keys(overrides).length ? ' · 已调整' : '');
        const limited = compose(get()).rules.filter((r) => r.ranges).length;
        rangeButton.disabled = !selected.length;
        rangeButton.textContent = limited ? '检查范围 · ' + limited + ' 项已限定' : '检查范围';
        note.textContent = '已选 ' + selected.length + ' 项 · 点击多选，长按或右键查看说明';
    }
    function change(next, layout = false) {
        try {
            save(next);
            if (layout) render();
            sync(refresh());
        } catch {
            sync(compose(get()).policy);
            note.textContent = '无法保存，请重试。';
        }
    }
    function render() {
        grid.replaceChildren();
        for (const item of get().items.filter((i) => i.visible)) {
            grid.append(
                riskButton(item, () => {
                    const state = get(),
                        ids = new Set(state.selected);
                    if (!ids.delete(item.id)) ids.add(item.id);
                    change({ ...state, selected: [...ids] });
                }),
            );
        }
    }
    const reset = button('恢复默认', () => {
        if (confirm('恢复默认排列、勾选和豁免设置？自定义按钮会隐藏，编辑过的规则会保留。'))
            change(resetLayout(get()), true);
    });
    section.append(
        row(el('strong', '你不能接受哪些内容？'), reset),
        grid,
        row(note, rangeButton),
        button('＋ 自定义与管理雷点', manage, 'ci-manage'),
        prefs,
    );
    render();
    sync(compose(get()).policy);
    return section;
}
