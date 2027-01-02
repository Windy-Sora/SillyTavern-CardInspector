import { RequestError } from '../domain/request-error.js';
import { keyScopes, scopedKeys, requireScope } from '../domain/key-scopes.js';
import { previewRoute } from './preview.js';
import { readConnections, selectConnection, putConnection, deleteConnection } from '../domain/connections.js';
import { saveProviderKey } from './keys.js';
import { providers, transport, cleanConfig } from '../domain/providers.js';
import { modelIds, explicitRoute, requestPayload } from './providers.js';
import { textRoute } from './text-route.js';
// Only transport settings cross this boundary. Never invoke the host chat pipeline.
async function savedKeys(source = 'deepseek') {
    const { secret_state, SECRET_KEYS } = await import(new URL('scripts/secrets.js', document.baseURI).href);
    const list = secret_state[SECRET_KEYS[source.toUpperCase()]];
    return Array.isArray(list)
        ? list.map(({ id, label, active }) => ({ id, label, active }))
        : list === true
          ? [{ active: true }]
          : [];
}
const supported = new Set([
    ...Object.keys(providers).map(transport),
    'perplexity',
    'nanogpt',
    'pollinations',
    'cometapi',
]);
export function routeFor(context, keys, choice, model) {
    const auto = choice === 'auto';
    const key = auto ? (keys.find((k) => k.active) ?? keys[0]) : keys.find((k) => k.id === choice);
    if (choice !== 'current' && key) {
        return {
            model,
            title: 'DeepSeek · ' + model,
            fields: { chat_completion_source: 'deepseek', secret_id: key.id },
        };
    }
    if (!auto && choice !== 'current') throw Error('所选密钥不可用，请重新选择');
    const s = context.chatCompletionSettings,
        source = s?.chat_completion_source;
    if (context.mainApi !== 'openai' || !supported.has(source))
        throw Error('请在酒馆配置 DeepSeek 或切换到支持的聊天补全模型');
    const current = context.getChatCompletionModel();
    if (!current) throw Error('请先在酒馆选择聊天模型');
    const fields = { chat_completion_source: source };
    if (source === 'custom')
        fields.custom_url = s.custom_url?.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
    else if (
        s.reverse_proxy &&
        ['openai', 'claude', 'makersuite', 'mistralai', 'deepseek', 'xai', 'moonshot', 'zai'].includes(source)
    ) {
        fields.reverse_proxy = s.reverse_proxy;
        fields.proxy_password = s.proxy_password;
    }
    if (source === 'siliconflow') fields.siliconflow_endpoint = s.siliconflow_endpoint;
    if (source === 'zai') fields.zai_endpoint = s.zai_endpoint;
    let title = '酒馆 · ' + source + ' / ' + current;
    if (source === 'custom' || fields.reverse_proxy) {
        let url;
        try {
            url = new URL(fields.custom_url || fields.reverse_proxy);
        } catch {
            throw Error('酒馆接口地址无效');
        }
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
            throw Error('请检查酒馆接口地址');
        title += ' · ' + url.origin;
    }
    return { model: current, title, fields };
}
export function modelHost(context, load = savedKeys, send = fetch) {
    const connections = () => readConnections(context().extensionSettings);
    const scopes = () => keyScopes(context().extensionSettings.cardInspectorKeyScopes, connections().items);
    async function keys(source = 'deepseek', url) {
        const entries = await load(transport(source));
        return transport(source) === 'custom' ? scopedKeys(entries, scopes(), source, url) : entries;
    }
    function persist(next) {
        const ctx = context();
        const bindings = scopes();
        ctx.extensionSettings.cardInspectorKeyScopes = [...keyScopes(bindings, next.items)];
        ctx.extensionSettings.cardInspectorLinks = next;
        // The complete legacy list has been migrated. Avoid retaining deleted entries.
        delete ctx.extensionSettings.cardInspectorConnections;
        delete ctx.extensionSettings.cardInspectorKeyId;
        ctx.saveSettingsDebounced();
        return next;
    }
    async function configured(source, input, secret, list = false, bind = false) {
        if (secret) return previewRoute(source, input, secret, list);
        const config = cleanConfig(source, input);
        const route = explicitRoute(
            source,
            config,
            config.keyId === 'none' ? [] : await load(transport(source)),
        );
        requireScope(scopes(), source, config, bind);
        return route;
    }
    return {
        connections,
        selected: () => connections().selected,
        selectConnection: (id) => persist(selectConnection(connections(), id)),
        deleteConnection: (id) => persist(deleteConnection(connections(), id)),
        async saveConnection(entry, secret = '', bind = false) {
            // Validate before writing the server secret. Only the resulting ID is persisted.
            const draft = { ...entry, keyId: secret ? 'preview' : entry.keyId };
            putConnection(connections(), draft);
            if (secret)
                draft.keyId = await saveProviderKey(
                    entry.source,
                    context,
                    secret,
                    send,
                    undefined,
                    entry.url,
                );
            else await configured(entry.source, entry, '', false, bind);
            requireScope(scopes(), draft.source, draft, Boolean(secret) || bind);
            return persist(putConnection(connections(), draft));
        },
        keys,
        async listModels(source, input, signal, secret = '') {
            const { fields } = await configured(source, { ...input, model: 'list' }, secret, true);
            const res = await send('/api/backends/chat-completions/status', {
                method: 'POST',
                headers: context().getRequestHeaders(),
                body: JSON.stringify(fields),
                signal,
            });
            if (!res.ok) throw Error('读取模型列表失败');
            return modelIds(await res.json());
        },
        async resolve(choice, model, draft, secret = '') {
            const ctx = context();
            let route;
            if (draft) route = await configured(choice.slice(4), draft, secret);
            else if (choice !== 'current' && choice !== 'auto') {
                const entry = connections().items.find((item) => item.id === choice);
                if (!entry) throw Error('连接已删除，请重新选择');
                route = await configured(entry.source, entry);
            } else {
                let keys = [];
                if (choice !== 'current') {
                    try {
                        keys = await load('deepseek');
                    } catch {
                        if (choice !== 'auto') throw Error('无法读取密钥列表');
                    }
                }
                if (
                    ctx.mainApi === 'textgenerationwebui' &&
                    (choice === 'current' || (choice === 'auto' && !keys.length))
                )
                    return textRoute(ctx);
                route = routeFor(ctx, keys, choice, model);
            }
            const { fields } = route;
            return {
                title: route.title,
                thinking: fields.chat_completion_source === 'deepseek',
                model: route.model,
                // In-memory identity only, never log or persist connection settings.
                resumeIdentity: JSON.stringify([
                    choice,
                    route.format,
                    { ...fields, proxy_password: undefined },
                ]),
                identity: secret ? 'preview' : JSON.stringify([choice, route.model, route.format, fields]),
                async client(body, signal) {
                    const res = await send('/api/backends/chat-completions/generate', {
                        method: 'POST',
                        headers: context().getRequestHeaders(),
                        body: JSON.stringify(requestPayload(body, route)),
                        signal,
                    });
                    const retryAfter = res.headers?.get?.('retry-after');
                    if (!res.ok) {
                        // Some proxies report exhausted credit as HTTP 429. Do not retry known hard errors.
                        if (res.status === 429) {
                            let data;
                            try {
                                data = await res.json();
                            } catch {
                                /* A gateway can return a non-JSON error page. */
                            }
                            const error = RequestError.provider(data, retryAfter);
                            if (error.kind !== 'provider') throw error;
                        }
                        throw RequestError.http(res.status, retryAfter);
                    }
                    const data = await res.json();
                    if (data?.error || data?.quota_error) throw RequestError.provider(data, retryAfter);
                    const choice = data?.choices?.[0];
                    if (choice) {
                        const stop =
                            data.stop_reason ??
                            data.content?.stop_reason ??
                            data.responseContent?.candidates?.[0]?.finishReason;
                        if (['MAX_TOKENS', 'max_tokens', 'length'].includes(stop))
                            choice.finish_reason = 'length';
                        else if (
                            ['SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'RECITATION', 'refusal'].includes(
                                stop,
                            )
                        )
                            choice.finish_reason = 'content_filter';
                        else if (
                            !choice.finish_reason &&
                            (stop === 'end_turn' ||
                                stop === 'STOP' ||
                                (!stop &&
                                    fields.chat_completion_source === 'claude' &&
                                    Array.isArray(data.content)) ||
                                (!stop &&
                                    fields.chat_completion_source === 'makersuite' &&
                                    data.responseContent?.parts))
                        )
                            choice.finish_reason = 'stop';
                    }
                    return data;
                },
            };
        },
    };
}
