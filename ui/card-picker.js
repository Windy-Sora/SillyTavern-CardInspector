import { button, el, search, select } from './dom.js';
import { tr } from './locale.js';
import { matchingCards } from '../domain/card-choices.js';

function portrait(card) {
    const icon = el('span', Array.from(card.label)[0] || '?', 'ci-portrait');
    icon.setAttribute('aria-hidden', 'true');
    const img = el('img');
    img.alt = '';
    img.loading = 'lazy';
    img.onload = () => icon.replaceChildren(img);
    img.onerror = () => img.remove();
    img.src = '/thumbnail?type=avatar&file=' + encodeURIComponent(card.id);
    icon.append(img);
    return icon;
}
function showCard(control, card) {
    const label = el('span', '', 'ci-card-caption');
    label.append(el('b', card.name || card.label.split(' · ')[0]), el('small', card.id));
    control.replaceChildren(portrait(card), label);
    control.title = card.label;
}
export function cardPicker(cards, initial, choices, onSelect, signal) {
    let current = initial;
    const control = button('', open, 'ci-card-title ci-card-open');
    control.setAttribute('aria-label', tr('角色卡'));
    control.setAttribute('aria-haspopup', 'dialog');
    function paint() {
        showCard(control, current);
        control.setAttribute('aria-label', tr('换卡') + ' · ' + current.label);
        control.append(el('span', tr('换卡') + ' ⌄', 'ci-change-card'));
    }
    paint();
    function open() {
        const modal = el('dialog', '', 'ci-panel ci-card-search');
        const close = () => modal.close();
        const title = el('strong', tr('选择角色卡'));
        const top = el('div', '', 'ci-search-top');
        top.append(title, button(tr('取消'), close));
        const input = search(tr('搜索角色名或文件名'), draw);
        input.setAttribute('aria-label', input.placeholder);
        const order = select(
            [
                ['recent', tr('最近使用')],
                ['added', tr('最近导入')],
            ],
            'recent',
            draw,
        );
        order.setAttribute('aria-label', tr('排序'));
        const fields = el('div', '', 'ci-search-fields');
        fields.append(input, order);
        const list = el('div', '', 'ci-card-list');
        function draw() {
            const matches = matchingCards(cards, input.value, order.value, choices.recent());
            list.replaceChildren();
            list.scrollTop = 0;
            if (!matches.length) list.append(el('p', tr('没有匹配的角色卡')));
            let offset = 0;
            function more() {
                const end = Math.min(matches.length, offset + 40);
                for (const card of matches.slice(offset, end)) {
                    const item = button(
                        '',
                        () => {
                            current = card;
                            choices.pick(card.id);
                            paint();
                            close();
                            onSelect();
                        },
                        'ci-card-option',
                    );
                    showCard(item, card);
                    item.setAttribute('aria-pressed', String(card.id === current.id));
                    if (card.current) item.append(el('small', tr('当前角色')));
                    list.append(item);
                }
                offset = end;
                if (offset < matches.length) {
                    const next = button(
                        tr('显示更多'),
                        () => {
                            next.remove();
                            more();
                        },
                        'ci-wide',
                    );
                    list.append(next);
                }
            }
            more();
        }
        input.onkeydown = (e) => {
            if (e.key === 'Enter' && !e.isComposing) {
                e.preventDefault();
                list.querySelector('button')?.click();
            }
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                list.querySelector('button')?.focus();
            }
        };
        modal.append(top, fields, list);
        document.body.append(modal);
        const dispose = () => modal.remove();
        signal.addEventListener('abort', dispose, { once: true });
        modal.onclose = () => {
            signal.removeEventListener('abort', dispose);
            dispose();
            control.focus();
        };
        draw();
        modal.showModal();
        input.focus();
    }
    return {
        root: control,
        get value() {
            return current.id;
        },
    };
}
