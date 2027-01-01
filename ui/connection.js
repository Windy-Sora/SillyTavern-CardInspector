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
            status.textContent = '切换失败，请重新打开面板。';
        }
    });
    picker.setAttribute('aria-label', '检查连接');
    const gear = button('⚙', () => open(false));
    gear.title = '管理连接';
    gear.setAttribute('aria-label', gear.title);
    const status = el('small');
    status.setAttribute('role', 'status');
    root.className = 'ci-connection';
    root.append(row(el('span', '检查接口'), picker, gear), status);
    let version = 0;
    function refresh() {
        const { items, selected } = models.connections();
        config.choice = selected;
        const opts = [...items.map((i) => [i.id, connectionTitle(i)]), ...builtins, ['add', '＋ 添加新连接']];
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
                    picker.selectedOptions[0].textContent += ' · ' + route.title;
                picker.title = route.title;
            })
            .catch(() => {
                if (ticket === version && !signal.aborted)
                    status.textContent = '连接不可用，请在齿轮中检查模型和密钥。';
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
            const query = search('搜索连接名、供应商或模型', filter);
            query.setAttribute('aria-label', '搜索连接');
            function filter(term) {
                const matching = items.filter((item) =>
                    [connectionTitle(item), providers[item.source], item.url]
                        .join(' ')
                        .toLowerCase()
                        .includes(term),
                );
                list.replaceChildren(...matching.map(card));
                if (!matching.length)
                    list.append(
                        el('p', term ? '没有匹配的连接。' : '还没有独立连接，可直接跟随酒馆或添加新连接。'),
                    );
            }
            const keysBySource = new Map();
            function card(item) {
                const active = selected === item.id;
                const box = el('article');
                const key = el('small', item.keyId === 'none' ? '无需密钥' : '正在读取密钥名称…');
                if (item.keyId !== 'none') {
                    const scope = JSON.stringify([item.source, item.url]);
                    if (!keysBySource.has(scope)) keysBySource.set(scope, models.keys(item.source, item.url));
                    keysBySource
                        .get(scope)
                        .then((keys) => {
                            const found = keys.find((k) => k.id === item.keyId);
                            key.textContent = found ? found.label || '酒馆已保存的密钥' : '原密钥不可用';
                        })
                        .catch(() => (key.textContent = '无法读取密钥名称'));
                }
                const info = [item.name ? providers[item.source] : '', item.model, item.url]
                    .filter(Boolean)
                    .join(' · ');
                const title = row(el('strong', connectionName(item)));
                if (active) title.append(el('small', '当前使用', 'ci-in-use'));
                const controls = row();
                if (!active)
                    controls.append(
                        button('使用', () => {
                            models.selectConnection(item.id);
                            refresh();
                            manage();
                        }),
                    );
                controls.append(
                    button('编辑', () => edit(item)),
                    button('删除', () => {
                        if (
                            !confirm(
                                '删除「' +
                                    connectionTitle(item) +
                                    '」？酒馆中的密钥会保留。' +
                                    (active ? '将切换为跟随酒馆当前连接。' : ''),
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
            const test = button('测试当前连接', async () => {
                test.disabled = true;
                message.textContent = '正在测试…';
                try {
                    const route = await models.resolve(selected, config.model);
                    if (!message.isConnected) return;
                    const start = performance.now();
                    await probe(route, AbortSignal.any([stop.signal, AbortSignal.timeout(45000)]));
                    message.textContent =
                        '已连通 · ' + Math.round(performance.now() - start) + ' ms · ' + route.title;
                } catch {
                    message.textContent = '未收到有效回复，请检查当前连接。';
                } finally {
                    test.disabled = false;
                }
            });
            dialog.replaceChildren(
                row(el('strong', '我的连接'), helpButton('connections'), button('完成', close)),
                row(
                    button('＋ 添加连接', () => edit(), 'ci-primary'),
                    test,
                ),
                el('small', '测试仅发送固定短句，可能产生少量费用。'),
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
