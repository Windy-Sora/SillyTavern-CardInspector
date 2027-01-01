import { ruleLabel } from './tag-display.js';
import { tr } from './locale.js';
import { presetTitle } from './preset-title.js';
import { helpButton } from './help.js';
import { activeRules, validateProfile } from '../domain/profiles.js';
import { el, row, button, check, label, select } from './dom.js';

// Edit a single button at a time. The parent owns persistence (library or unsaved preset).
export function editWaivers(parent, items, apply) {
    const dialog = el('dialog', '', 'ci-panel ci-waivers');
    const body = el('div');
    const status = el('small');
    status.setAttribute('role', 'alert');
    let index = 0,
        rows,
        dirty = false;
    const picker = select(
        items.map(({ profile, id }, i) => [
            i,
            (presetTitle({ profile, id }) || tr('当前草稿')) +
                (profile.waivers?.length ? ' · ' + profile.waivers.length + tr(' 条') : ''),
        ]),
        0,
        (value) => {
            if (dirty && !confirm(tr('放弃未保存的豁免修改并切换方案？'))) {
                picker.value = String(index);
                return;
            }
            index = Number(value);
            load();
        },
    );
    picker.setAttribute('aria-label', tr('豁免所属按钮'));
    function load() {
        rows = structuredClone(items[index].profile.waivers ?? []);
        dirty = false;
        status.textContent = '';
        render();
    }
    function render() {
        const profile = items[index].profile;
        const targets = activeRules(profile)
            .filter((r) => !r.positive)
            .map((r) => [r.id, ruleLabel(r)]);
        const names = new Map(targets);
        body.replaceChildren();
        for (const [i, w] of rows.entries()) {
            const card = el('div', '', 'ci-waiver');
            const toggle = check(w.enabled, (v) => {
                dirty = true;
                w.enabled = v;
            });
            const target = select(
                names.has(w.rule) ? targets : [[w.rule, tr('未启用 · ') + w.rule], ...targets],
                w.rule,
                (v) => {
                    dirty = true;
                    w.rule = v;
                },
            );
            target.setAttribute('aria-label', tr('适用雷点'));
            const text = el('textarea');
            text.maxLength = 300;
            text.rows = 2;
            text.value = w.text;
            text.placeholder = tr('例如：只出现在梦境中，醒来后未实际发生');
            text.setAttribute('aria-label', tr('豁免条件'));
            text.oninput = () => {
                dirty = true;
                w.text = text.value;
            };
            card.append(
                el('small', tr('适用雷点')),
                row(
                    target,
                    label(tr('启用'), toggle),
                    button(tr('删除'), () => {
                        dirty = true;
                        rows.splice(i, 1);
                        render();
                    }),
                ),
                text,
            );
            body.append(card);
        }
        const add = button(tr('＋ 新增豁免'), () => {
            rows.push({ rule: targets[0][0], enabled: true, text: '' });
            dirty = true;
            render();
            body.querySelector('.ci-waiver:last-of-type textarea')?.focus();
        });
        add.disabled = !targets.length || rows.length >= 50;
        if (!targets.length) body.append(el('small', tr('请先在方案中选择要检查的雷点。')));
        body.append(add);
    }
    const save = button(
        tr('保存豁免'),
        () => {
            const item = items[index];
            try {
                const next = validateProfile({
                    ...item.profile,
                    name: item.profile.name.trim() || '草稿',
                    waivers: rows,
                });
                apply(item, next.waivers);
                dialog.close();
            } catch (e) {
                status.textContent = e.message || tr('无法保存豁免。');
            }
        },
        'ci-primary',
    );
    dialog.append(
        row(el('strong', tr('自定义豁免')), helpButton('waivers')),
        row(el('span', tr('所属按钮')), picker),
        el(
            'small',
            tr(
                '条件随按钮保存。勾选该按钮时，AI 只对指定雷点判断例外。同一雷点满足任一条件即可。条件将发送给检查模型，本地关键词扫描不应用。',
            ),
        ),
        body,
        status,
        row(
            save,
            button(tr('取消'), () => dialog.close()),
        ),
    );
    load();
    dialog.onclose = () => dialog.remove();
    parent.append(dialog);
    dialog.showModal();
}
