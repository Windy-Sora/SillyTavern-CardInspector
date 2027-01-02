import { tr } from './locale.js';
import { helpButton } from './help.js';
import { builtins, connectionTitle, connectionName } from '../domain/connections.js';
import { providers } from '../domain/providers.js';
import { button, el, row, select, search } from './dom.js';
import { editConnection } from './connection-editor.js';
import { probe } from '../app/probe.js';

export function connection(root, models, config, signal) {
    const picker = select([], null, (id) => {
        picker.value = config.choice;
        if (id === 'add') return open(true);
        try {
            models.selectConnection(id);
            refresh();
        } catch {
            status.textContent = tr('切换失败，请重新打开面板。');
        }
    });
    picker.setAttribute('aria-label', tr('检查连接'));
    const gear = button('⚙', () => open(false));
    gear.title = tr('管理连接');
    gear.setAttribute('aria-label', gear.title);
    const status = el('small');
    status.setAttribute('role', 'status');
    root.className = 'ci-connection';
    root.append(row(el('span', tr('检查接口')), picker, gear), status);
    let version = 0;
    function refresh() {
        const { items, selected } = models.connections();
        config.choice = selected;
        const opts = [
            ...items.map((i) => [i.id, connectionTitle(i)]),
            ...builtins.map(([id, text]) => [id, tr(text)]),
            ['add', tr('＋ 添加新连接')],
        ];
        picker.replaceChildren(...opts.map(([id, title]) => new Option(title, id)));
        picker.value = selected;
        picker.title = picker.selectedOptions[0]?.textContent ?? '';
        status.textContent = '';
        const ticket = ++version;
        models
            .resolve(selected, config.model)
            .then((route) => {
                if (ticket !== version || signal.aborted) return;
                if (selected === 'current' || selected === 'auto')
                    picker.selectedOptions[0].textContent =
                        route.title + ' · ' + picker.selectedOptions[0].textContent;
                picker.title = route.title;
            })
            .catch(() => {
                if (ticket === version && !signal.aborted)
                    status.textContent = tr('连接不可用，请在齿轮中检查模型和密钥。');
            });
    }
    function open(add) {
        const dialog = el('dialog', '', 'ci-panel ci-links');
        const stop = new AbortController();
        const close = () => {
            if (dialog.open) dialog.close();
            stop.abort();
            dialog.remove();
        };
        dialog.onclose = close;
        signal.addEventListener('abort', close, { once: true, signal: stop.signal });
        root.append(dialog);
        dialog.showModal();
        const edit = (item) =>
            editConnection(
                dialog,
                models,
                item,
                stop.signal,
                () => {
                    refresh();
                    if (add) close();
                    else manage();
                },
                add ? close : manage,
            );
        function manage() {
            const { items, selected } = models.connections();
            const list = el('div', '', 'ci-links-list');
            const message = el('small');
            message.setAttribute('role', 'status');
            const query = search(tr('搜索连接名、供应商或模型'), filter);
            query.setAttribute('aria-label', tr('搜索连接'));
            function filter(term) {
                const matching = items.filter((item) =>
                    [connectionTitle(item), tr(providers[item.source]), item.url]
                        .join(' ')
                        .toLowerCase()
                        .includes(term),
                );
                list.replaceChildren(...matching.map(card));
                if (!matching.length)
                    list.append(
                        el(
                            'p',
                            term
                                ? tr('没有匹配的连接。')
                                : tr('还没有独立连接，可直接跟随酒馆或添加新连接。'),
                        ),
                    );
            }
            const keysBySource = new Map();
            function card(item) {
                const active = selected === item.id;
                const box = el('article');
                const key = el('small', item.keyId === 'none' ? tr('无需密钥') : tr('正在读取密钥名称…'));
                if (item.keyId !== 'none') {
                    const scope = JSON.stringify([item.source, item.url]);
                    if (!keysBySource.has(scope)) keysBySource.set(scope, models.keys(item.source, item.url));
                    keysBySource
                        .get(scope)
                        .then((keys) => {
                            const found = keys.find((k) => k.id === item.keyId);
                            key.textContent = found
                                ? found.label || tr('酒馆已保存的密钥')
                                : tr('原密钥不可用');
                        })
                        .catch(() => (key.textContent = tr('无法读取密钥名称')));
                }
                const info = [item.name ? providers[item.source] : '', item.model, item.url]
                    .filter(Boolean)
                    .join(' · ');
                const title = row(el('strong', connectionName(item)));
                if (active) title.append(el('small', tr('当前使用'), 'ci-in-use'));
                const controls = row();
                if (!active)
                    controls.append(
                        button(tr('使用'), () => {
                            models.selectConnection(item.id);
                            refresh();
                            manage();
                        }),
                    );
                controls.append(
                    button(tr('编辑'), () => edit(item)),
                    button(tr('删除'), () => {
                        if (
                            !confirm(
                                tr('删除「') +
                                    connectionTitle(item) +
                                    tr('」？酒馆中的密钥会保留。') +
                                    (active ? tr('将切换为跟随酒馆当前连接。') : ''),
                            )
                        )
                            return;
                        models.deleteConnection(item.id);
                        refresh();
                        manage();
                    }),
                );
                box.append(title, el('div', info), key, controls);
                return box;
            }
            const test = button(tr('测试当前连接'), async () => {
                test.disabled = true;
                message.textContent = tr('正在测试…');
                try {
                    const route = await models.resolve(selected, config.model);
                    if (!message.isConnected) return;
                    const start = performance.now();
                    await probe(route, AbortSignal.any([stop.signal, AbortSignal.timeout(45000)]));
                    message.textContent =
                        tr('已连通 · ') + Math.round(performance.now() - start) + ' ms · ' + route.title;
                } catch {
                    message.textContent = tr('未收到有效回复，请检查当前连接。');
                } finally {
                    test.disabled = false;
                }
            });
            dialog.replaceChildren(
                row(el('strong', tr('我的连接')), helpButton('connections'), button(tr('完成'), close)),
                row(
                    button(tr('＋ 添加连接'), () => edit(), 'ci-primary'),
                    test,
                ),
                el('small', tr('测试仅发送固定短句，可能产生少量费用。')),
                message,
            );
            if (items.length) dialog.append(query);
            dialog.append(list);
            filter('');
            dialog.scrollTop = 0;
        }
        if (add) edit();
        else manage();
    }
    refresh();
}
