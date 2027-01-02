import { bookSelection } from '../domain/book-selection.js';
import { button, el, check, label, search } from './dom.js';
import { tr } from './locale.js';

// Both screens use the same linked-book defaults and preserve missing selections for a retry.
export function bookPicker({
    data,
    catalog,
    saved,
    options,
    refresh,
    change,
    allowClear = false,
    onEdit,
    reset,
}) {
    const names = catalog ?? [];
    const linked = data.extensions?.world;
    const { wanted, selected: selectedBooks, unavailable } = bookSelection(catalog, linked, saved?.books);
    const embedded = check(Boolean(data.character_book) && (saved?.embedded ?? true), () => update(true));
    embedded.disabled = !data.character_book;
    const list = el('div', '', 'ci-books');

    const scope = el('summary');
    function state() {
        return { books: [...wanted], embedded: embedded.checked };
    }
    function update(manual = false) {
        scope.textContent =
            tr('世界书 · ') +
            [embedded.checked ? tr('内嵌书') : '', ...selectedBooks()].filter(Boolean).join(tr('、'));
        if (!embedded.checked && !selectedBooks().length)
            scope.textContent = tr('世界书 · 未选择（仅检查角色卡）');

        change(state());
        if (manual) onEdit?.(state());
    }
    function filter(q) {
        list.replaceChildren();
        for (const name of names.filter((n) => n.toLowerCase().includes(q))) {
            list.append(
                label(
                    (name === linked ? tr('关联 · ') : '') + name,
                    check(wanted.has(name), (v) => {
                        if (v) wanted.add(name);
                        else wanted.delete(name);
                        update(true);
                    }),
                ),
            );
        }
    }
    const booksBox = el('details', '', 'ci-sources');
    booksBox.append(scope);
    if (data.character_book) booksBox.append(label(tr('包含内嵌书'), embedded));
    options.append(booksBox);
    const input = search(tr('筛选外部书 · 可多选'), filter);
    if (allowClear && (names.length || data.character_book))
        booksBox.append(
            button(tr('仅角色卡'), () => {
                wanted.clear();
                embedded.checked = false;
                input.value = '';
                filter('');
                update(true);
            }),
        );
    if (unavailable) {
        options.append(
            el('p', tr('外部书目或关联书不可用，未列入本次范围'), 'ci-warning'),
            button(tr('刷新清单'), refresh),
        );
    }
    if (reset) booksBox.append(button(tr('恢复自动关联'), reset));
    if (names.length) booksBox.append(input, list);
    else if (!data.character_book) booksBox.append(el('small', tr('暂无世界书')));

    filter('');
    update();
    return { selectedBooks, unavailable };
}
