import { bookPicker } from './book-picker.js';
import { el, select, button } from './dom.js';
import { tr } from './locale.js';

// Draft selections live only for this visit to Advanced tools. Never switch the host chat.
export function specialistSources({ catalog, reader, selection, signal }) {
    const root = el('section', '', 'ci-specialist-sources');
    const cards = catalog.cards();
    const drafts = new Map([[selection.avatar, selection]]);
    const picker = select(
        cards.map((c) => [c.id, c.label]),
        selection.avatar,
        refresh,
    );
    picker.className = 'ci-wide';
    const title = el('label', tr('角色卡'));
    title.append(picker);
    const books = el('div');
    root.append(title, books);
    let active = null,
        sequence = 0;
    function ready(value) {
        active = value;
        for (const b of root.parentElement?.querySelectorAll('.ci-specialist-run') ?? []) b.disabled = !value;
    }
    async function refresh() {
        const avatar = picker.value,
            token = ++sequence;
        ready(null);
        books.replaceChildren(el('small', tr('读取来源清单…')));
        const [card, list] = await Promise.allSettled([
            Promise.resolve().then(() => reader.card(avatar, signal)),
            Promise.resolve().then(() => catalog.names()),
        ]);
        if (signal.aborted || token !== sequence) return;
        books.replaceChildren();
        if (!avatar || !card.value) {
            books.append(el('p', tr('完整卡片读取失败，未扫描'), 'ci-warning'), button(tr('重试'), refresh));
            return;
        }
        const saved = drafts.get(avatar);
        const controls = bookPicker({
            data: card.value,
            catalog: list.value,
            saved,
            allowClear: true,
            options: books,
            refresh,
            change: (next) => {
                drafts.set(avatar, { avatar, ...next });
            },
        });
        if (controls.unavailable) {
            const proceed = button(tr('忽略缺失的世界书'), () => {
                if (token !== sequence) return;
                proceed.disabled = true;
                ready(controls);
            });
            books.append(proceed);
        } else ready(controls);
    }
    refresh();
    return {
        root,
        selection: () => (active ? { ...drafts.get(picker.value), books: active.selectedBooks() } : null),
    };
}
