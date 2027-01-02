import { guides } from './guide-setting.js';
import { exceptionText, filterGuide } from './filter-guide.js';
import { openGuide } from './tag-guide.js';
import { tr } from './locale.js';
import { editRanges } from './dimensions.js';
import { helpButton } from './help.js';
import { editWaivers } from './waivers.js';
import { levels, explanations } from '../domain/rating.js';
import { tagPicker } from './tag-picker.js';
import { selectableAllowances as allowances } from '../domain/policy.js';
import { editRule } from './preferences.js';
import { activeRules, validateProfile } from '../domain/profiles.js';
import { el, button, row, label, check, select } from './dom.js';

export function editPreset(root, item, commit, back, exportOne) {
    const p = structuredClone(item.profile);
    const copySlot = el('div');
    let picker = tagPicker(p, copySlot);
    const name = el('input');
    name.placeholder = tr('按钮名称');
    name.maxLength = 80;
    name.value = p.name;
    name.setAttribute('aria-label', tr('按钮名称'));
    const description = el('input');
    description.placeholder = tr('方案说明（选填）');
    description.maxLength = 500;
    description.value = item.description;
    description.setAttribute('aria-label', tr('方案说明'));
    const visible = check(item.visible);
    const explanation = el('small', tr(explanations[p.strictness]));
    const strictness = select(
        Object.entries(levels).map(([key, title]) => [key, tr(title)]),
        p.strictness,
        (value) => {
            p.strictness = value;
            explanation.textContent = tr(explanations[value]);
        },
    );
    strictness.setAttribute('aria-label', tr('判定严格度'));
    const error = el('small');
    error.setAttribute('role', 'status');
    const allow = el('div');
    for (const [key, name] of Object.entries(allowances))
        allow.append(
            label(
                tr(name),
                check(p.allowances[key], (v) => {
                    p.allowances[key] = v;
                    picker.dispatchEvent(new Event('refresh'));
                }),
            ),
            ...(guides.enabled() ? [el('small', exceptionText(key), 'ci-exception-hint')] : []),
        );
    allow.append(
        el(
            'small',
            tr(
                '亲密关系只查玩家以外的异性，家人和朋友间的普通亲近不算。开启任一豁免会同时检查出轨和第三者插足。',
            ),
        ),
    );
    allow.append(
        button(tr('自定义豁免'), () =>
            editWaivers(root, [{ profile: p }], (_, rows) => {
                p.waivers = rows;
                waiverCount.textContent = tr('自定义 ') + rows.length + tr(' 条，保存方案后生效。');
            }),
        ),
    );
    const waiverCount = el('small', tr('自定义 ') + (p.waivers?.length ?? 0) + tr(' 条'));
    allow.append(waiverCount);
    const history = el('div');
    history.append(el('small', tr('短期经历标准，仅在启用对应标签时生效。')));
    for (const [key, name] of Object.entries({
        subject: tr('检查对象'),
        time: tr('时期'),
        count: tr('最少不同对象人数（可留空）'),
        window: tr('时间窗，如半年（可留空）'),
    })) {
        const box = el('input');
        box.value = p.history[key] ?? '';
        if (key === 'count') {
            box.type = 'number';
            box.min = 2;
            box.max = 9999;
        }
        box.oninput = () => {
            p.history[key] = key === 'count' ? (box.value ? Number(box.value) : null) : box.value;
        };
        history.append(label(name, box));
    }
    function bind() {
        picker.addEventListener('preset', () =>
            allow
                .querySelectorAll('input')
                .forEach((box, i) => (box.checked = p.allowances[Object.keys(allowances)[i]])),
        );
    }
    bind();
    const custom = el('div');
    function rebuild() {
        const next = tagPicker(p, copySlot);
        next.hidden = picker.hidden;
        picker.replaceWith(next);
        picker = next;
        bind();
        listRules();
    }
    function edit(rule) {
        editRule(root, rule, (updated) => {
            const pending = structuredClone(p);
            if (rule) pending.custom[p.custom.indexOf(rule)] = updated;
            else {
                pending.custom.push(updated);
                pending.preferences[updated.id] = { enabled: true, severity: 'block' };
            }
            try {
                validateProfile({ ...pending, name: 'draft' });
            } catch {
                alert(tr('请检查必填项、匹配词和长度。最多 50 条自定义规则。'));
                return false;
            }
            Object.assign(p, pending);
            rebuild();
            return true;
        });
    }
    function listRules() {
        custom.replaceChildren(button(tr('添加自写规则'), () => edit()));
        for (const r of p.custom)
            custom.append(
                row(
                    el('span', r.label),
                    button(tr('编辑'), () => edit(r)),
                    button(tr('删除'), () => {
                        if (!confirm(tr('从当前草稿删除这条规则？'))) return;
                        p.custom.splice(p.custom.indexOf(r), 1);
                        delete p.preferences[r.id];
                        if (p.ranges) delete p.ranges[r.id];
                        if (p.waivers) {
                            p.waivers = p.waivers.filter((w) => w.rule !== r.id);
                            waiverCount.textContent = tr('自定义 ') + p.waivers.length + tr(' 条');
                        }
                        rebuild();
                    }),
                ),
            );
    }
    listRules();
    const tools = el('div', '', 'ci-tools');
    const panels = [allow, custom, history];
    [tr('豁免范围'), tr('自写规则'), tr('经历条件')].forEach((name, i) => {
        const pane = panels[i];
        pane.hidden = true;
        const action = button(name, () => {
            const show = pane.hidden;
            panels.forEach((item, j) => {
                item.hidden = !(show && i === j);
                tools.children[j].setAttribute('aria-expanded', String(!item.hidden));
            });
            if (show) options.scrollTop = 0;
        });
        action.setAttribute('aria-expanded', 'false');
        tools.append(action);
    });
    tools.append(
        button(tr('检查范围'), () =>
            editRanges(root, [{ profile: p }], ([updated]) => {
                if (updated.profile.ranges) p.ranges = updated.profile.ranges;
                else delete p.ranges;
                rebuild();
            }),
        ),
    );
    const advanced = el('details');
    advanced.append(
        el('summary', tr('判定严格度 · ') + tr(levels[p.strictness])),
        row(strictness, explanation),
    );
    strictness.addEventListener('change', () => {
        advanced.firstChild.textContent = tr('判定严格度 · ') + tr(levels[p.strictness]);
    });
    function submit(action) {
        try {
            const profile = validateProfile({ ...p, name: name.value });
            if (!activeRules(profile).some((r) => !r.positive)) throw Error(tr('请至少选择一个雷点。'));
            action({ ...item, visible: visible.checked, description: description.value.trim(), profile });
        } catch (e) {
            error.textContent = e.message || tr('请检查按钮名称和规则设置。');
        }
    }
    const preview = button(tr('预览组合说明'), () => {
        const draft = {
            ...item,
            description: description.value,
            profile: { ...p, name: name.value.trim() || tr('草稿') },
        };
        openGuide(preview, filterGuide(null, draft));
    });
    const editor = el('div', '', 'ci-preset-editor');
    const fields = el('div', '', 'ci-preset-fields');
    fields.append(name, copySlot, description, ...(guides.enabled() ? [preview] : []));
    const heading = row(
        el('strong', tr('编辑雷点组合')),
        helpButton('risks'),
        label(tr('放到主界面'), visible),
    );
    const options = el('div', '', 'ci-preset-options');
    options.append(tools, ...panels, advanced);
    const settings = button(tr('高级设置'), () => setAdvanced(options.hidden), 'ci-preset-settings');
    function setAdvanced(open) {
        settings.setAttribute('aria-expanded', String(open));
        options.hidden = !open;
        picker.hidden = open;
    }
    setAdvanced(false);
    const body = el('div', '', 'ci-preset-body');
    body.append(heading, fields, picker, settings, options);
    const footer = row(
        error,
        button(tr('导出'), () => submit(exportOne)),
        button(tr('取消'), back),
        button(tr('保存方案'), () => submit(commit), 'ci-primary'),
    );
    footer.classList.add('ci-save');
    editor.append(body, footer);
    root.replaceChildren(editor);
    root.closest('.ci-main-scroll, dialog')?.scrollTo(0, 0);
}
