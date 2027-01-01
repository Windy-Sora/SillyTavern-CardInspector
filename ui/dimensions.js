import { ruleLabel } from './tag-display.js';
import { tr } from './locale.js';
import { presetTitle } from './preset-title.js';
import { axes, alternatives } from '../domain/dimensions.js';
import { activeRules } from '../domain/profiles.js';
import { el, button, row, check, label, select } from './dom.js';

// Work on draft copies. Switching the edited rule never writes to the user's settings.
export function editRanges(parent, items, apply) {
    const targets = items.flatMap((item) =>
        activeRules(item.profile)
            .filter((r) => !r.positive)
            .map((rule) => ({ item, rule, groups: structuredClone(rule.ranges ?? [{}]) })),
    );
    const dialog = el('dialog', '', 'ci-panel ci-ranges');
    const body = el('div');
    const error = el('small');
    error.setAttribute('role', 'alert');
    let index = 0;
    const picker = select(
        targets.map(({ item, rule }, i) => [i, (presetTitle(item) || tr('草稿')) + ' / ' + ruleLabel(rule)]),
        0,
        (v) => {
            index = Number(v);
            render();
        },
    );
    picker.setAttribute('aria-label', tr('所属方案和雷点'));
    function render() {
        body.replaceChildren();
        const target = targets[index];
        if (!target) {
            body.append(el('p', tr('请先勾选要检查的雷点。')));
            return;
        }
        const { groups } = target;
        const add = button(tr('＋ 或者满足另一组'), () => {
            groups.push({});
            render();
        });
        const status = el('small');
        function refresh() {
            const empty = groups.some((g) => !Object.keys(g).length);
            add.disabled = empty || groups.length >= 100;
            status.textContent = empty
                ? groups.length > 1
                    ? tr('请选好新增条件或移除空白组。')
                    : tr('当前不限范围，所有情况都查。')
                : tr('符合任一组就提醒。');
            picker.options[index].textContent =
                (presetTitle(target.item) || tr('草稿')) +
                ' / ' +
                ruleLabel(target.rule) +
                (empty ? '' : tr(' · 已限定'));
        }
        groups.forEach((clause, j) => {
            const card = el('section', '', 'ci-range-group');
            card.append(
                row(
                    el('strong', j ? tr('或者 · 条件 ') + (j + 1) : tr('条件 1')),
                    button(groups.length > 1 ? tr('移除这组') : tr('恢复不限'), () => {
                        if (groups.length > 1) groups.splice(j, 1);
                        else groups[0] = {};
                        render();
                    }),
                ),
            );
            for (const [key, axis] of Object.entries(axes)) {
                const field = el('fieldset');
                field.append(el('legend', tr(axis.title)));
                const options = row();
                for (const value of axis.values) {
                    const input = check(clause[key]?.includes(value) ?? false, (on) => {
                        const list = new Set(clause[key]);
                        if (on) list.add(value);
                        else list.delete(value);
                        if (list.size) clause[key] = [...list];
                        else delete clause[key];
                        refresh();
                    });
                    options.append(label(tr(value), input));
                }
                field.append(options);
                card.append(field);
            }
            body.append(card);
        });
        body.append(row(add, status));
        refresh();
    }
    function save() {
        try {
            const draft = items.map((item) => ({
                ...item,
                profile: { ...item.profile, ranges: { ...item.profile.ranges } },
            }));
            for (const [i, { item, rule, groups }] of targets.entries()) {
                const ranges = draft[items.indexOf(item)].profile.ranges;
                if (groups.length === 1 && !Object.keys(groups[0]).length) delete ranges[rule.id];
                else {
                    if (groups.some((g) => !Object.keys(g).length)) {
                        index = i;
                        picker.value = String(i);
                        render();
                        throw Error(tr('请补全或移除空白组。'));
                    }
                    ranges[rule.id] = alternatives(groups);
                }
            }
            for (const { profile } of draft) if (!Object.keys(profile.ranges).length) delete profile.ranges;
            apply(draft);
            dialog.close();
        } catch (e) {
            error.textContent = e.message || tr('保存失败，请重试。');
        }
    }
    dialog.append(
        el('strong', tr('只提醒哪些情况？')),
        picker,
        el(
            'small',
            tr(
                '每一栏留空表示不限，勾多项时符合其中一项即可。不同栏须在同一事件中同时满足。证据不足会保留待核。',
            ),
        ),
        el(
            'small',
            tr(
                '例如只介意主角必死，勾选「不可避开」和「主要角色」。玩家本人单独勾选。多个方案同时检查同一标签时，任一方案未限定就会全部检查。',
            ),
        ),
        el('small', tr('描写程度可单独选。后台生成指任务主动创作，单纯记录不算。')),
        body,
        error,
        row(
            ...(targets.length ? [button(tr('保存范围'), save, 'ci-primary')] : []),
            button(tr('取消'), () => dialog.close()),
        ),
    );
    render();
    dialog.onclose = () => dialog.remove();
    parent.append(dialog);
    dialog.showModal();
}
