import { tr } from './locale.js';
import { helpButton } from './help.js';
import { providers, gateways, transport, endpoint } from '../domain/providers.js';
import { probe } from '../app/probe.js';
import { el, button, row, select } from './dom.js';

function field(title, input) {
    const label = el('label', title, 'ci-link-field');
    input.setAttribute('aria-label', title);
    label.append(input);
    return label;
}
function input(value = '', placeholder = '') {
    const node = el('input');
    node.value = value;
    node.placeholder = placeholder;
    node.autocomplete = 'off';
    node.spellcheck = false;
    return node;
}
export function editConnection(dialog, models, item, outer, saved, cancel) {
    const stop = new AbortController();
    const signal = AbortSignal.any([outer, stop.signal]);
    const cancelEdit = () => {
        stop.abort();
        cancel();
    };
    const source = select(
        Object.entries(providers).map(([key, title]) => [key, tr(title)]),
        item?.source ?? 'deepseek',
        () => render(false),
    );
    const name = input(item?.name, tr('留空自动命名'));
    name.maxLength = 80;
    const body = el('fieldset');
    const status = el('small');
    status.setAttribute('role', 'status');
    const cancelButton = button(tr('取消'), cancelEdit);
    dialog.replaceChildren(
        row(el('strong', item ? tr('编辑连接') : tr('添加连接')), helpButton('connections'), cancelButton),
        field(tr('供应商'), source),
        body,
        status,
    );
    dialog.scrollTop = 0;
    let revision = 0,
        request;
    async function render(initial) {
        request?.abort();
        const version = ++revision;
        const live = () => version === revision && !signal.aborted && dialog.open;
        const provider = source.value;
        const compatible = transport(provider) === 'custom';
        const existing = initial ? item : null;
        const url = input(existing?.url ?? gateways[provider] ?? '', 'https://example.com/v1');
        const model = input(existing?.model, tr('搜索或输入模型名'));
        model.type = 'search';
        const secret = input('', tr('粘贴 API Key'));
        secret.type = 'password';
        secret.autocomplete = 'new-password';
        const reveal = button(tr('显示'), () => {
            secret.type = secret.type === 'password' ? 'text' : 'password';
            reveal.textContent = secret.type === 'password' ? tr('显示') : tr('隐藏');
        });
        const newKey = el('div');
        newKey.append(
            row(secret, reveal),
            el('small', tr('保存时写入酒馆密钥库。首次添加会成为该密钥组的默认项。')),
        );
        secret.setAttribute('aria-label', 'API Key');
        const keys = select([], null, () => {
            secret.value = '';
            newKey.hidden = keys.value !== 'new';
            clear();
            if (newKey.hidden && !compatible) load();
            if (unbound()) status.textContent = tr('请保存并确认密钥归属后再查询模型或测试。');
        });
        keys.setAttribute('aria-label', tr('已保存密钥'));
        const format = select(
            [
                ['auto', tr('自动匹配')],
                ['classic', tr('标准 max_tokens')],
                ['modern', tr('推理模型 max_completion_tokens')],
            ],
            existing?.format ?? 'auto',
        );
        const data = () => ({
            id: item?.id,
            source: provider,
            name: name.value.trim(),
            model: model.value.trim(),
            url: url.value.trim(),
            format: format.value,
            keyId: keys.value === 'new' ? '' : keys.value,
        });
        const unbound = () => keys.selectedOptions[0]?.dataset.unbound === 'true';
        const token = () => (keys.value === 'new' ? secret.value.trim() : '');
        const list = el('datalist');
        list.id = 'ci-model-list-' + version;
        model.setAttribute('list', list.id);
        const reload = button('↻', () => load());
        reload.title = tr('刷新模型列表');
        reload.setAttribute('aria-label', reload.title);
        function clear() {
            request?.abort();
            request = null;
            list.replaceChildren();
            reload.disabled = false;
            status.textContent = '';
        }
        function validate() {
            if (compatible) endpoint(url.value);
            if (keys.value === 'new' && (!token() || /\s/.test(token())))
                throw Error(tr('请填写完整的 API Key'));
            if (!keys.value) throw Error(tr('请选择有效密钥'));
        }
        async function load() {
            clear();
            try {
                validate();
            } catch (e) {
                status.textContent = e.message;
                return;
            }
            if (unbound()) {
                status.textContent = tr('请先填写模型名并保存连接，确认密钥归属。');
                return;
            }
            const job = (request = new AbortController());
            reload.disabled = true;
            status.textContent = tr('正在读取模型列表…');
            try {
                const ids = await models.listModels(
                    provider,
                    data(),
                    AbortSignal.any([job.signal, signal, AbortSignal.timeout(15000)]),
                    token(),
                );
                if (!live() || job !== request) return;
                list.replaceChildren(...ids.map((id) => new Option(id, id)));
                status.textContent = tr('已读取 ') + ids.length + tr(' 个模型，点击模型框选择或手填。');
            } catch {
                if (live() && job === request)
                    status.textContent = tr('无法读取模型列表，可手填模型名后测试连接。');
            } finally {
                if (live() && job === request) reload.disabled = false;
            }
        }
        let keyRevision = 0;
        url.oninput = () => {
            keyRevision++;
            keys.replaceChildren(
                new Option(tr('输入新密钥'), 'new'),
                new Option(tr('无需密钥 · 本地服务'), 'none'),
            );
            keys.value = 'new';
            secret.value = '';
            newKey.hidden = false;
            model.value = '';
            clear();
        };
        url.onchange = () => refreshKeys();
        secret.oninput = (event) => {
            clear();
            if (!compatible && event.inputType === 'insertFromPaste' && token() && live()) load();
        };
        // Compatible endpoints require an explicit request, even for pasted keys.
        secret.onchange = () => {
            if (!compatible && token() && !request && live()) load();
        };
        model.oninput = format.onchange = () => {
            status.textContent = '';
        };
        async function perform(write) {
            clear();
            try {
                validate();
                if (!model.value.trim()) throw Error(tr('请选择或填写模型名'));
                const draft = data(),
                    value = token();
                const bind = unbound();
                if (bind) {
                    if (!write) throw Error(tr('请先保存连接并确认密钥归属。'));
                    if (
                        !confirm(
                            tr('将所选密钥绑定到 ') +
                                tr(providers[provider]) +
                                tr('（') +
                                endpoint(draft.url) +
                                tr('）？请核对供应商与完整地址。'),
                        )
                    )
                        return;
                }
                source.disabled = body.disabled = true;
                if (write) {
                    cancelButton.disabled = true;
                    dialog.oncancel = (e) => e.preventDefault();
                    status.textContent = tr('正在保存…');
                    await models.saveConnection(draft, value, bind);
                    secret.value = '';
                    if (live()) {
                        stop.abort();
                        saved();
                    }
                } else {
                    status.textContent = tr('正在测试…');
                    const route = await models.resolve('api:' + provider, undefined, draft, value);
                    if (!live()) return;
                    const start = performance.now();
                    await probe(route, AbortSignal.any([signal, AbortSignal.timeout(45000)]));
                    if (live())
                        status.textContent = tr('已连通 · ') + Math.round(performance.now() - start) + ' ms';
                }
            } catch (e) {
                if (live())
                    status.textContent =
                        e.name === 'TimeoutError'
                            ? tr('请求超时，请检查网络。')
                            : e instanceof TypeError || e instanceof SyntaxError
                              ? tr('连接失败，请检查地址、密钥和响应格式。')
                              : e.message;
            } finally {
                dialog.oncancel = null;
                if (live()) source.disabled = body.disabled = cancelButton.disabled = false;
            }
        }
        const advanced = el('details');
        advanced.append(el('summary', tr('高级设置')), field(tr('连接名称'), name));
        if (compatible || provider === 'openai') advanced.append(field(tr('输出参数'), format));
        status.textContent = '';
        body.replaceChildren();
        body.disabled = true;
        if (compatible) {
            const address = field('Base URL', url);
            if (Object.hasOwn(gateways, provider) && gateways[provider]) {
                const details = el('details');
                details.append(el('summary', tr('接口地址 · ') + new URL(url.value).host), address);
                url.addEventListener('change', () => {
                    try {
                        details.firstChild.textContent = tr('接口地址 · ') + new URL(url.value).host;
                    } catch {
                        details.firstChild.textContent = tr('请检查接口地址');
                    }
                });
                body.append(details);
            } else body.append(address);
        }
        body.append(
            keys,
            newKey,
            field(tr('模型'), row(model, reload)),
            list,
            advanced,
            el(
                'small',
                compatible
                    ? tr('核对地址后点 ↻ 查询模型。未绑定的密钥需先填模型名并保存。测试可能产生少量费用。')
                    : tr('填完密钥后自动查询模型。测试只发固定短句，可能产生少量费用。'),
            ),
            row(
                button(tr('测试连接'), () => perform(false)),
                button(tr('保存'), () => perform(true), 'ci-primary'),
            ),
        );
        model.setAttribute('aria-label', tr('模型名'));
        async function refreshKeys(preferred) {
            const ticket = ++keyRevision;
            const current = () => live() && ticket === keyRevision;
            let entries = [];
            try {
                entries = (await models.keys(provider, url.value)).filter((k) => k.id);
            } catch {
                if (current()) status.textContent = tr('无法读取酒馆密钥列表。');
            }
            if (!current()) return;
            const choices = [new Option(tr('输入新密钥'), 'new')];
            entries.forEach((key, i) => {
                const label = key.label || tr('密钥 ') + (i + 1);
                const option = new Option(key.unbound ? tr('未绑定 · ') + label : label, key.id);
                if (key.unbound) option.dataset.unbound = 'true';
                choices.push(option);
            });
            if (compatible) choices.push(new Option(tr('无需密钥 · 本地服务'), 'none'));
            const selected = preferred ?? keys.value;
            keys.replaceChildren(...choices);
            keys.hidden = choices.length === 1;
            keys.value = choices.some((o) => o.value === selected) ? selected : 'new';
            newKey.hidden = keys.value !== 'new';
            if (preferred && newKey.hidden && !compatible) load();
            if (preferred && !newKey.hidden) status.textContent = tr('原密钥不可用或绑定冲突，请重新配置。');
        }
        await refreshKeys(existing?.keyId);
        if (live()) body.disabled = false;
    }
    render(true);
}
