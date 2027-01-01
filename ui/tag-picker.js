import { tags, searchTags, shortcuts, setTag, legacyTag } from '../domain/tags.js';
import { copyChoices } from './playstyles.js';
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
const names = { block: '绝对雷', warn: '仅提醒' };
const symbols = { block: '✓ ', warn: '! ' };
const mapped = new Map(catalog.map((r) => [legacyTag(r.id), r.id]).filter(([key]) => key));

export function tagPicker(p) {
    const root = el('div', '', 'ci-picker'),
        list = el('div', '', 'ci-taglist'),
        count = el('small');
    const query = search('搜标签或俗称，例如 NTR、青梅竹马', () => draw(true));
    query.setAttribute('aria-label', '搜索玩家标签');
    const sections = select(
        [['', '全部分类'], ...[...new Set(tags.map((t) => t.group))].map((k) => [k, k])],
        '',
        () => {
            view = '全部';
            query.value = '';
            draw(true);
        },
    );
    sections.setAttribute('aria-label', '标签分类');
    let view = '常用';
    const tabs = ['常用', '已选', '全部'].map((v) =>
        button(v, () => {
            view = v;
            sections.value = '';
            query.value = '';
            draw(true);
        }),
    );
    const presets = select([['', '从快捷方案复制…'], ...shortcuts.map((s, i) => [i, s.name])], '', (v) => {
        const s = shortcuts[v];
        presets.value = '';
        if (!s) return;
        if (!confirm(s.description + '。替换当前内置偏好和豁免，保留自定义项。保存后生效。')) return;
        copyChoices(p, s);
        root.dispatchEvent(new Event('preset'));
        view = '已选';
        query.value = '';
        sections.value = '';
        draw(true);
    });
    presets.setAttribute('aria-label', '从快捷方案复制');

    const extras = [...catalog.filter((r) => !legacyTag(r.id)), ...p.custom].map((r) => ({
        id: r.id,
        name: r.label,
        group: r.category === '自定义' ? '自定义' : '其他规则',
        meaning: r.definition || r.label,
        extra: true,
    }));
    function protectedTag(t) {
        return enabled(p.allowances) && ['T041', 'T042'].includes(t.id);
    }
    function value(t) {
        const pref = p.preferences[mapped.get(t.id) ?? t.id];
        const current = p.tags?.[t.id];
        if (current && (!protectedTag(t) || names[current])) return names[current] ? current : '';
        return pref?.enabled || protectedTag(t) ? (pref.severity === 'block' ? 'block' : 'warn') : '';
    }
    function choose(t, v) {
        if (protectedTag(t) && !['warn', 'block'].includes(v)) return details(t);
        if (t.extra) {
            const pref = p.preferences[t.id];
            pref.enabled = !!v;
            if (v) pref.severity = v;
        } else setTag(p, t.id, v);
        draw(false, t.id);
    }
    function details(t) {
        const box = el('dialog', '', 'ci-panel ci-choice');
        box.append(
            row(
                el('strong', t.name),
                button('关闭', () => box.close()),
            ),
            el('p', t.meaning),
        );
        if (t.boundary) box.append(el('small', t.boundary));
        if (protectedTag(t)) box.append(el('p', '已开启关系豁免，仍须检查出轨和第三者插足。'));
        const opts = protectedTag(t) ? ['block', 'warn'] : ['block', 'warn', ''];
        const actions = row();
        function option(v) {
            const b = button(
                names[v] ?? '不检查',
                () => {
                    box.close();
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
        if (!t.extra) {
            const more = el('details');
            more.append(el('summary', '标签资料'));
            if (t.aliases) more.append(el('p', t.aliases));
            if (t.refs) more.append(el('p', 'VNDB ' + t.refs + '（~ 为近似）'));
            box.append(more);
        }
        box.onclose = () => box.remove();
        root.append(box);
        box.showModal();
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
        b.setAttribute('aria-label', '标签 ' + t.name);
        b.setAttribute('aria-pressed', String(!!v));
        b.setAttribute('aria-description', names[v] ?? '未设');
        b.title = (names[v] ?? '未选') + ' · ' + t.meaning;
        let timer, origin;
        function clear() {
            clearTimeout(timer);
        }
        function open() {
            clear();
            if (!root.querySelector('dialog[open]')) details(t);
        }
        b.oncontextmenu = (e) => {
            e.preventDefault();
            open();
        };
        b.onkeydown = (e) => {
            if (e.key === '?' || e.key === 'F2') {
                e.preventDefault();
                open();
            }
        };
        b.onpointerdown = (e) => {
            if (e.button !== 0) return;
            origin = e;
            timer = setTimeout(open, 520);
        };
        b.onpointermove = (e) => {
            if (origin && Math.hypot(e.clientX - origin.clientX, e.clientY - origin.clientY) > 9) clear();
        };
        b.onpointerup = b.onpointercancel = b.onpointerleave = clear;
        return b;
    }
    const favorites = tags
        .filter((t) => common.has(t.id))
        .sort((a, b) => Number(b.group === 'NTR与背叛') - Number(a.group === 'NTR与背叛'));
    function draw(reset = false, focus) {
        const y = reset ? 0 : list.scrollTop;
        const term = query.value.trim().toLowerCase();
        const selected = [...tags, ...extras].filter((t) => value(t));
        count.textContent = '已选 ' + selected.length + ' 项';
        tabs.forEach((b) => b.setAttribute('aria-pressed', String(!term && b.textContent === view)));
        const shown = term
            ? [...searchTags(term), ...extras.filter((t) => t.name.toLowerCase().includes(term))]
            : view === '常用'
              ? favorites
              : view === '已选'
                ? selected
                : sections.value
                  ? searchTags('', sections.value)
                  : [...tags, ...extras];
        list.replaceChildren();
        const groups = new Map();
        for (const t of shown) {
            if (!groups.has(t.group)) {
                const group = el('div', '', 'ci-chips');
                list.append(el('small', t.group, 'ci-group'), group);
                groups.set(t.group, group);
            }
            groups.get(t.group).append(chip(t));
        }
        if (!shown.length) list.append(el('p', term ? '没找到标签，可以在下方自定义。' : '尚未选择标签。'));
        list.scrollTop = y;
        if (focus) list.querySelector('[data-tag="' + focus + '"]')?.focus({ preventScroll: true });
    }
    root.append(
        row(presets, count),
        query,
        row(...tabs, sections),
        el('small', '点选或取消绝对雷，长按、右键或 F2 查看定义或改为仅提醒。'),
        list,
    );
    root.addEventListener('refresh', () => draw());
    draw();
    return root;
}
