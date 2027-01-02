import { button, el, row, search } from './dom.js';
import { tr } from './locale.js';
import { reportCache } from '../app/report-cache.js';

function caption(item) {
    return [item.title, item.model, new Date(item.time).toLocaleString()].filter(Boolean).join(' · ');
}
function reportBody(item) {
    const body = el('div', '', 'ci-archive-text');
    body.append(el('strong', item.verdict), el('p', item.details));
    return body;
}
// Only report text is rendered. Opening a previous report never replays its actions.
export function duplicateNotice(item) {
    const box = el('section', '', 'ci-duplicate');
    box.setAttribute('role', 'status');
    box.append(el('strong', tr('相同内容和设置已检查过')), el('small', item.avatar + ' · ' + caption(item)));
    const fold = el('details');
    fold.append(el('summary', tr('查看上次报告 · 不消耗 Token')), reportBody(item));
    box.append(fold);
    return box;
}
let serial = 0;
export const recordId = () => globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + ++serial;

export function sessionHistory(storage) {
    const cache = reportCache(storage);
    async function show(root) {
        const list = el('section', '', 'ci-history');
        root.replaceChildren(list);
        const status = el('small', tr('正在读取记录…'));
        list.append(status);
        const items = await cache.list();
        if (!root.contains(list)) return;
        status.textContent = cache.unavailable()
            ? tr('浏览器存储不可用，记录可能仅在当前面板有效。')
            : tr('本浏览器按账号保留最多 50 条报告，30 天后过期。报告可能含剧透。');
        if (!items.length) {
            list.append(el('p', tr('还没有检查记录。')));
            return;
        }
        const results = el('div');
        function filter(query) {
            results.replaceChildren();
            for (const item of items) {
                if (
                    ![item.avatar, item.title, item.model, item.verdict]
                        .join(' ')
                        .toLowerCase()
                        .includes(query)
                )
                    continue;
                const box = el('details');
                const heading = el('summary');
                heading.append(el('b', item.avatar), el('small', caption(item)), el('div', item.verdict));
                if (item.incomplete) heading.append(el('small', tr('仅作记录 · 不复用')));
                const remove = button(tr('删除'), () => erase(item.id));
                box.append(heading, remove);
                box.ontoggle = () => {
                    if (box.open && !box.querySelector('.ci-archive-text'))
                        box.insertBefore(reportBody(item), remove);
                };
                results.append(box);
            }
            if (!results.children.length) results.append(el('p', tr('没有匹配的记录')));
        }
        async function erase(id) {
            if (!confirm(tr(id ? '删除这条报告及其缓存？' : '清空全部检查记录和报告缓存？'))) return;
            if (id) await cache.remove(id);
            else await cache.clear();
            if (!root.contains(list)) return;
            if (cache.unavailable()) status.textContent = tr('存储不可用，无法确认已删除浏览器中的记录。');
            else return show(root);
            if (id)
                items.splice(
                    items.findIndex((x) => x.id === id),
                    1,
                );
            else items.length = 0;
            filter('');
        }
        const input = search(tr('搜索角色、检查类型或模型'), filter);
        input.setAttribute('aria-label', input.placeholder);
        list.append(
            row(
                input,
                button(tr('清空记录'), () => erase()),
            ),
            results,
        );
        filter('');
    }
    return { record: cache.save, find: (keys) => cache.find(keys), show };
}
