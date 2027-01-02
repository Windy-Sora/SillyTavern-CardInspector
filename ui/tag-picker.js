import { guides } from './guide-setting.js';
import { bindGuide, openGuide, ruleGuide } from './tag-guide.js';
import { displayTag, extraLabels, groupName } from './tag-display.js';
import { tr } from './locale.js';
import { tags, matchesTagText, searchTags, shortcuts, setTag, legacyTag } from '../domain/tags.js';
import { copyChoices } from './playstyles.js';
import { isBlocking } from '../domain/rating.js';
import { enabled } from '../domain/policy.js';
import { catalog } from '../domain/profiles.js';
import { button, el, row, select, search } from './dom.js';

const common = new Set(
    [
        12, 15, 19, 20, 23, 25, 29, 31, 33, 37, 38, 39, 41, 42, 43, 45, 46, 47, 51, 53, 55, 56, 58, 62, 63,
        64, 65, 68, 70, 71, 80, 107, 134, 135, 139, 140, 143, 151, 158, 211, 212, 217, 219, 221, 246, 247,
        248, 253, 254, 261, 274, 275, 281, 282, 289, 293,
    ].map((n) => 'T' + String(n).padStart(3, '0')),
);

const symbols = { block: '✓ ', warn: '! ' };
const mapped = new Map(catalog.map((r) => [legacyTag(r.id), r.id]).filter(([key]) => key));

export function tagPicker(p, copySlot) {
    const names = { block: tr('绝对雷'), warn: tr('仅提醒') };
    const root = el('div', '', 'ci-picker'),
        list = el('div', '', 'ci-taglist'),
        count = el('small');
    const query = search(tr('搜标签或俗称，例如 NTR、青梅竹马'), () => draw(true));
    query.setAttribute('aria-label', tr('搜索玩家标签'));
    const sections = select(
        [['', tr('全部分类')], ...[...new Set(tags.map((t) => t.group))].map((k) => [k, groupName(k)])],
        '',
        () => {
            view = '全部';
            query.value = '';
            draw(true);
        },
    );
    sections.setAttribute('aria-label', tr('标签分类'));
    let view = '常用';
    const views = ['常用', '已选', '全部'];
    const tabs = views.map((v) =>
        button(tr(v), () => {
            view = v;
            sections.value = '';
            query.value = '';
            draw(true);
        }),
    );
    const presets = select(
        [['', tr('从快捷方案复制…')], ...shortcuts.map((s, i) => [i, tr(s.name)])],
        '',
        (v) => {
            const s = shortcuts[v];
            presets.value = '';
            if (!s) return;
            if (!confirm(tr(s.description) + tr('。替换当前内置偏好和豁免，保留自定义项。保存后生效。')))
                return;
            copyChoices(p, s);
            root.dispatchEvent(new Event('preset'));
            view = '已选';
            query.value = '';
            sections.value = '';
            draw(true);
        },
    );
    presets.setAttribute('aria-label', tr('从快捷方案复制'));

    function extraRules() {
        return [...catalog.filter((r) => !legacyTag(r.id)), ...p.custom].map((r) => ({
            ...ruleGuide(r),
            search: extraLabels(r),
            group: r.category === '自定义' ? tr('自定义') : tr('其他规则'),
        }));
    }
    let extras = extraRules();
    function protectedTag(t) {
        return enabled(p.allowances) && ['T041', 'T042'].includes(t.id);
    }
    function value(t) {
        const pref = p.preferences[mapped.get(t.id) ?? t.id];
        const current = p.tags?.[t.id];
        if (current && (!protectedTag(t) || names[current])) return names[current] ? current : '';
        return pref?.enabled || protectedTag(t) ? (isBlocking(pref.severity) ? 'block' : 'warn') : '';
    }
    function choose(t, v) {
        if (protectedTag(t) && !['warn', 'block'].includes(v))
            return openGuide(list.querySelector('[data-tag="' + t.id + '"]'), t, controls);
        if (t.extra) {
            const pref = p.preferences[t.id];
            pref.enabled = !!v;
            if (v) pref.severity = v;
        } else setTag(p, t.id, v);
        draw(false, t.id);
    }
    function controls(t, close) {
        const box = el('div');
        if (protectedTag(t)) box.append(el('p', tr('已开启关系豁免，仍须检查出轨和第三者插足。')));
        const opts = protectedTag(t) ? ['block', 'warn'] : ['block', 'warn', ''];
        const actions = row();
        function option(v) {
            const b = button(
                names[v] ?? tr('不检查'),
                () => {
                    close();
                    choose(t, v);
                },
                'ci-chip',
            );
            b.dataset.state = v;
            b.setAttribute('aria-pressed', String(value(t) === v));
            return b;
        }
        actions.append(...opts.map(option));
        box.append(actions);
        return box;
    }
    function chip(t) {
        const v = value(t);
        const b = button(
            (symbols[v] ?? '') + t.name,
            () => {
                if (!root.querySelector('dialog[open]')) choose(t, v ? '' : 'block');
            },
            'ci-chip',
        );
        b.dataset.state = v;
        b.dataset.tag = t.id;
        b.setAttribute('aria-label', tr('标签 ') + t.name);
        b.setAttribute('aria-pressed', String(!!v));
        b.setAttribute('aria-description', names[v] ?? tr('未设'));
        bindGuide(b, () => t, controls);
        return b;
    }
    const favorites = tags
        .filter((t) => common.has(t.id))
        .sort((a, b) => Number(b.group === 'NTR与背叛') - Number(a.group === 'NTR与背叛'));
    function draw(reset = false, focus) {
        const y = reset ? 0 : list.scrollTop;
        const term = query.value.trim().toLowerCase();
        const selected = [...tags, ...extras].filter((t) => value(t));
        count.textContent = tr('已选 ') + selected.length + tr(' 项');
        tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(!term && views[i] === view)));
        const shown = term
            ? [
                  ...searchTags(term, sections.value),
                  ...(sections.value ? [] : extras.filter((t) => matchesTagText(term, t.search))),
              ]
            : view === '常用'
              ? favorites
              : view === '已选'
                ? selected
                : sections.value
                  ? searchTags('', sections.value)
                  : [...tags, ...extras];
        list.replaceChildren();
        const groups = new Map();
        for (const raw of shown) {
            const t = displayTag(raw);
            if (!groups.has(t.group)) {
                const group = el('div', '', 'ci-chips');
                list.append(el('small', t.group, 'ci-group'), group);
                groups.set(t.group, group);
            }
            groups.get(t.group).append(chip(t));
        }
        if (!shown.length)
            list.append(
                el('p', term ? tr('没找到标签，可在高级设置中添加自写规则。') : tr('尚未选择标签。')),
            );
        list.scrollTop = y;
        if (focus) list.querySelector('[data-tag="' + focus + '"]')?.focus({ preventScroll: true });
    }
    copySlot.replaceChildren(presets);
    root.append(
        row(query, count),
        row(...tabs, sections),
        el(
            'small',
            guides.enabled()
                ? tr('点击切换绝对雷，悬停预览。长按、右键或 F2 看说明或改为仅提醒。')
                : tr('点击切换绝对雷，长按、右键或 F2 调整等级。'),
        ),
        list,
    );
    root.addEventListener('refresh', () => {
        extras = extraRules();
        draw();
    });
    draw();
    return root;
}
