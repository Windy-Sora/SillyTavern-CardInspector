import { englishHelp } from './help-en.js';
import { tr, interfaceLocale } from './locale.js';
import { button, el, row, search } from './dom.js';
import { topics } from './help-topics.js';

const chapters = new Map(topics.map((topic) => [topic.id, topic]));
export function helpTopics(locale) {
    return locale === 'en' ? topics.map((topic) => ({ ...topic, ...englishHelp[topic.id] })) : topics;
}
const text = ({ title, aliases, steps, example }) => [title, aliases, ...steps.flat(), example].join(' ');
const searchable = topics.map((topic) =>
    [text(topic), text(englishHelp[topic.id] ?? topic)].join(' ').toLowerCase(),
);
function chapter(id) {
    return interfaceLocale() === 'en' ? (englishHelp[id] ?? chapters.get(id)) : chapters.get(id);
}

export function helpButton(id) {
    const control = button(
        id ? '?' : tr('ⓘ 帮助'),
        () => openHelp(control, id),
        id ? 'ci-help-shortcut' : 'ci-help-button',
    );
    control.title = id ? tr('帮助 · ') + chapter(id).title : tr('使用帮助');
    control.setAttribute('aria-label', control.title);
    control.setAttribute('aria-haspopup', 'dialog');
    return control;
}

function article(topic, jump) {
    const content = el('div', '', 'ci-help-article');
    for (const [title, text] of topic.steps) {
        const line = el('div');
        line.append(el('b', title), el('div', text));
        content.append(line);
    }
    if (topic.example) {
        const sample = el('div', '', 'ci-help-example');
        sample.append(el('b', tr('示例')), el('div', topic.example));
        content.append(sample);
    }
    const links = topic.related.map((id) => button(chapter(id).title, () => jump(id), 'ci-help-link'));
    content.append(row(el('small', tr('相关章节')), ...links));
    return content;
}

function openHelp(trigger, initial) {
    const parent = trigger.closest('dialog');
    const dialog = el('dialog', '', 'ci-panel ci-help');
    dialog.setAttribute('aria-label', tr('CardInspector 使用帮助'));
    const close = button(tr('关闭帮助'), () => dialog.close());
    const list = el('div', '', 'ci-help-list');
    const input = search(tr('搜索帮助，例如「豁免」「接口」'), (q) => render(q));
    input.setAttribute('aria-label', tr('搜索帮助'));
    const heading = el('strong', tr('使用帮助'));
    heading.tabIndex = -1;
    heading.autofocus = true;
    dialog.append(row(heading, close), input, list);

    function jump(id) {
        input.value = '';
        render('', id);
    }
    function render(query, target) {
        list.replaceChildren();
        const terms = query.split(/\s+/);
        let active;
        helpTopics(interfaceLocale()).forEach((topic, index) => {
            if (!terms.every((word) => searchable[index].includes(word))) return;
            const item = el('details');
            const label = el('summary');
            label.append(el('span', String(index + 1).padStart(2, '0')), el('b', topic.title));
            item.append(label, article(topic, jump));
            if (topic.id === target) active = item;
            list.append(item);
        });
        if (!list.childElementCount) list.append(el('p', tr('没有找到相关章节，试试更短的关键词。')));
        if (query && list.childElementCount === 1 && list.firstChild.tagName === 'DETAILS')
            list.firstChild.open = true;
        list.scrollTop = 0;
        if (active) {
            active.open = true;
            active.firstChild.focus({ preventScroll: true });
            list.scrollTop = active.offsetTop;
        }
    }
    const cleanup = () => {
        parent.removeEventListener('close', cleanup);
        dialog.remove();
    };
    parent.addEventListener('close', cleanup, { once: true });
    dialog.onclose = cleanup;
    parent.append(dialog);
    dialog.showModal();
    render('', initial);
}
