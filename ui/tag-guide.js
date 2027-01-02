import { guides } from './guide-setting.js';
import { guideTag, relatedTags, guideExample } from '../domain/tag-guide.js';
import { tr, interfaceLocale } from './locale.js';
import { displayTag, ruleLabel } from './tag-display.js';
import { button, el } from './dom.js';

// Keep model-specific instructions out of player-facing explanations.
function describe(tag) {
    const shown = displayTag(tag);
    if (interfaceLocale() !== 'zh') return shown;
    switch (tag.id) {
        case 'T037':
            return {
                ...shown,
                meaning: '已有的恋爱关系被第三者介入。受影响的可能是玩家，也可能是其他角色。',
                boundary: '暗恋的人选择了别人，和已经交往的伴侣被第三者介入，是两种情况。',
            };
        case 'T054':
            return { ...shown, boundary: '这段经历发生在故事开始前，不代表当前关系也会出问题。' };
        case 'T063':
            return {
                ...shown,
                meaning: '角色与玩家以外的异性有过明确的伴侣式身体亲密经历。',
                boundary:
                    '和玩家本人的经历、同性之间的关系、亲人照料、朋友拥抱都不算。只知道谈过恋爱也不够。对象不明确时需要再核实。',
            };
        default:
            return shown;
    }
}
import { guideGestures } from './tag-gestures.js';

// Built-in legacy rules use Chinese search hints. Keep user-authored wording intact.
const legacyMeaning = new Map(
    Object.entries({
        multiple: 'A character has several partners at the same time, including consensual arrangements.',
        substitute: 'Someone treats a partner as a replacement or takes advantage of their feelings.',
        coerce: 'A character uses force, threats or confinement to control someone.',
        agency: 'The story makes choices for the player or removes the option to refuse.',
        ending: 'The story forces a breakup, separation or other fixed ending.',
        progression: 'Relationship stages or scores change as events unfold.',
        parallel:
            'Look for clues about overlapping romances or love triangles. A clue alone does not prove betrayal.',
        pressure: 'A character uses blackmail, threats or manipulation to get their way.',
        bridge: 'Embedded commands can trigger tasks or write to stored data.',
        script: 'The material contains scripts or dynamic calls. Their presence alone does not establish harm.',
    }),
);
export function ruleGuide(rule) {
    const tag = guideTag(rule.id);
    if (tag) return describe(tag);
    return {
        id: rule.id,
        name: ruleLabel(rule),
        extra: true,
        meaning:
            (interfaceLocale() === 'en' && legacyMeaning.get(rule.id)) ||
            rule.definition ||
            rule.hints?.join(tr('、')) ||
            ruleLabel(rule),
        boundary: rule.exclusions,
        subject: rule.subject,
        time: rule.time,
    };
}
function field(title, text) {
    const section = el('div', '', 'ci-guide-field');
    section.append(el('b', title), el('div', text));
    return section;
}
function links(targets, go) {
    const group = el('div', '', 'ci-guide-links');
    for (const t of targets) group.append(button(t.name, () => go(t)));
    return group;
}
function body(tag, go) {
    const content = el('div', '', 'ci-guide-body');
    if (tag.members) {
        content.append(el('div', tag.summary, 'ci-guide-summary'));
        if (tag.description) content.append(field(tr('方案说明'), tag.description));
        for (const { title, text } of tag.notes) content.append(field(title, text));
        if (tag.members.length)
            content.append(el('b', tr('检查明细 · {count} 项', { count: tag.members.length })));
        for (const t of tag.members) {
            const item = button('', () => go(t), 'ci-guide-member');
            item.append(el('b', t.name), el('span', t.block ? tr('绝对雷') : tr('仅提醒'), 'ci-guide-level'));
            for (const detail of t.details) {
                item.append(el('span', detail.title + ' · ' + detail.lines.join(tr(' 或 '))));
            }
            content.append(item);
        }
        return content;
    }
    content.append(el('div', tag.meaning));
    if (tag.boundary) content.append(field(tag.extra ? tr('例外') : tr('容易混淆的地方'), tag.boundary));
    if (tag.subject) content.append(field(tr('对象'), tag.subject));
    if (tag.time) content.append(field(tr('时间范围'), tag.time));
    if (tag.extra) return content;
    const example = guideExample(tag.id, interfaceLocale());
    if (example) content.append(field(tr('符合的例子'), example.yes), field(tr('不算的例子'), example.no));
    const related = relatedTags(tag.id).slice(0, 6).map(describe);
    if (related.length) content.append(el('b', tr('相关标签')), links(related, go));
    const info = el('details');
    info.append(
        el('summary', tr('标签资料')),
        el('div', [tag.id, tag.alternate, tag.aliases].filter(Boolean).join(' · ')),
    );
    if (tag.refs) info.append(el('div', 'VNDB ' + tag.refs + tr('（~ 为近似）')));
    content.append(info);
    return content;
}

const previews = new WeakMap();
function preview(anchor, tag, open) {
    const parent = anchor.closest('dialog');
    if (!parent || !parent.open || !HTMLElement.prototype.showPopover) return;
    previews.get(parent)?.();
    const tip = el('div', '', 'ci-guide-preview');
    tip.popover = 'manual';
    const sample = tag.members?.[0] ?? tag;
    tip.append(el('strong', tag.name), el('div', tag.summary ?? sample.meaning ?? tr('尚未设置雷点')));
    if (tag.members?.length)
        tip.append(el('small', tr('检查明细 · {count} 项', { count: tag.members.length })));
    else if (sample.boundary) tip.append(el('small', sample.boundary));
    const action = button(tr('查看完整说明'), open);
    tip.append(action);
    const events = new AbortController();
    const opts = { signal: events.signal };
    let timeout;
    function dismiss() {
        clearTimeout(timeout);
        events.abort();
        tip.remove();
        previews.delete(parent);
    }
    const wait = () => {
        clearTimeout(timeout);
        timeout = setTimeout(dismiss, 220);
    };
    previews.set(parent, dismiss);
    parent.append(tip);
    tip.showPopover();
    const box = anchor.getBoundingClientRect();
    const above = box.top - tip.offsetHeight - 5;
    const left = Math.max(8, Math.min(box.left, innerWidth - tip.offsetWidth - 8));
    tip.style.left = left + 'px';
    tip.style.top =
        (above >= 8 ? above : Math.max(8, Math.min(box.bottom + 5, innerHeight - tip.offsetHeight - 8))) +
        'px';
    for (const target of [anchor, tip]) {
        target.addEventListener('pointerleave', wait, opts);
        target.addEventListener('pointerenter', () => clearTimeout(timeout), opts);
    }
    parent.addEventListener('close', dismiss, opts);
    parent.addEventListener(
        'scroll',
        (e) => {
            if (!tip.contains(e.target)) dismiss();
        },
        { ...opts, capture: true },
    );
    parent.addEventListener(
        'pointerdown',
        (e) => {
            if (!tip.contains(e.target)) dismiss();
        },
        opts,
    );
    parent.addEventListener(
        'keydown',
        (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                dismiss();
            }
        },
        opts,
    );
    window.addEventListener('resize', dismiss, opts);
}
export function openGuide(anchor, initial, controls) {
    const parent = anchor.closest('dialog');
    if (!anchor.isConnected || !parent?.open || parent.querySelector('dialog[open]')) return;
    previews.get(parent)?.();
    const dialog = el('dialog', '', 'ci-panel ci-choice ci-guide');
    dialog.lang = interfaceLocale();
    const stack = [];
    function draw(tag) {
        dialog.setAttribute('aria-label', tag.name);
        const close = button('×', () => dialog.close());
        close.setAttribute('aria-label', tr('关闭'));
        const header = el('header', '', 'ci-guide-head');
        if (stack.length) header.append(button(tr('上一级'), () => draw(stack.pop())));
        header.append(el('strong', tag.name), close);
        const go = (next) => {
            if (stack.length === 24) stack.shift();
            stack.push(tag);
            draw(next);
        };
        dialog.replaceChildren(header);
        if (tag.group && guides.enabled()) dialog.append(el('small', tag.group));
        if (controls) dialog.append(controls(tag, () => dialog.close()));
        if (guides.enabled()) dialog.append(body(tag, go));
        dialog.scrollTop = 0;
        if (dialog.open) header.querySelector('button').focus({ preventScroll: true });
    }
    draw(initial.members || initial.extra ? initial : describe(initial));
    dialog.onclose = () => {
        dialog.remove();
        if (anchor.isConnected) anchor.focus({ preventScroll: true });
    };
    parent.append(dialog);
    dialog.showModal();
}
export function bindGuide(anchor, getTag, controls) {
    const open = () => openGuide(anchor, getTag(), controls);
    guideGestures(
        anchor,
        open,
        !guides.enabled()
            ? null
            : () => {
                  const tag = getTag();
                  preview(anchor, tag.members || tag.extra ? tag : describe(tag), open);
              },
    );
}
