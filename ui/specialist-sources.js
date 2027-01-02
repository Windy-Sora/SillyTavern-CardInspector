import { cardPicker } from './card-picker.js';
import { bookPicker } from './book-picker.js';
import { el, button } from './dom.js';
import { tr } from './locale.js';

// Keep drafts across tab changes without altering the host chat or saved basic scope.
export function specialistSources({ catalog, reader, selection, signal, choices, drafts, remember }) {
    const root = el('section', '', 'ci-specialist-sources');
    const cards = catalog.cards();
    if (!drafts.has(selection.avatar) && selection.books) drafts.set(selection.avatar, selection);
    const picker = cardPicker(
        cards,
        cards.find((c) => c.id === selection.avatar),
        choices,
        refresh,
        signal,
    );
    const books = el('div');
    root.append(picker.root, books);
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
        remember({ avatar });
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
        const saved = drafts.get(avatar) ?? choices.get(avatar, card.value.extensions?.world);
        const controls = bookPicker({
            data: card.value,
            catalog: list.value,
            saved,
            allowClear: true,
            options: books,
            refresh,
            change: (next) => {
                drafts.set(avatar, { avatar, ...next });
                remember(drafts.get(avatar));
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
        selection: () =>
            active
                ? {
                      ...drafts.get(picker.value),
                      books: active.selectedBooks(),
                      unavailable: active.unavailable,
                  }
                : null,
    };
}
