import { providers, gateways, transport } from '../domain/providers.js';

// Only the masked label is visible to the picker. Never expose a short key in full.
export function keyLabel(source, value, url, now = new Date()) {
    let vendor = providers[source];
    if (transport(source) === 'custom' && url) {
        const host = new URL(url).host;
        if (!gateways[source] || host !== new URL(gateways[source]).host)
            vendor = (source === 'custom' ? 'OpenAI 兼容' : vendor) + ' (' + host + ')';
    }
    const pad = (n) => String(n).padStart(2, '0');
    const date = [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
    const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(pad).join(':');
    const prefix = value.length > 5 ? value.slice(0, 5) + '…' : '•••••';
    return [vendor, date + ' ' + time, prefix].join(' · ');
}

// Use SillyTavern's server-side secret store. Only IDs and labels come back.
let saving = false;
export function saveDeepSeekKey(context, value, send, load) {
    return saveProviderKey('deepseek', context, value, send, load);
}
export async function saveProviderKey(
    source,
    context,
    value,
    send = fetch,
    load = () => import(new URL('scripts/secrets.js', document.baseURI).href),
    url,
) {
    if (saving) throw Error('正在保存密钥，请稍候。');
    value = value.trim();
    if (!value || /\s/.test(value)) throw Error('请输入完整的 API Key，不要包含空格。');
    saving = true;
    let written = false;
    try {
        const api = await load();
        const key = api.SECRET_KEYS[transport(source).toUpperCase()];
        if (!key || typeof api.readSecretState !== 'function') throw Error();
        const post = async (action, data) => {
            const res = await send('/api/secrets/' + action, {
                method: 'POST',
                redirect: 'error',
                headers: context().getRequestHeaders(),
                ...(data ? { body: JSON.stringify(data) } : {}),
            });
            if (!res.ok) throw Error();
            return res;
        };
        const state = await (await post('read')).json();
        const keys = state[key] ?? [];
        if (!Array.isArray(keys) || keys.some((k) => !k.id)) throw Error();
        const previous = keys.find((k) => k.active)?.id;
        if (keys.length && !previous) throw Error();
        const label = keyLabel(source, value, url);
        const response = await post('write', { key, value, label });
        written = true;
        // Writing activates the new key. Finish restoration even if the panel is closed.
        try {
            if (previous) await post('rotate', { key, id: previous });
        } finally {
            await api.readSecretState();
        }
        const { id } = await response.json();
        const current = api.secret_state[key];
        if (
            !id ||
            !current?.some((k) => k.id === id) ||
            !current.some((k) => k.id === (previous ?? id) && k.active)
        )
            throw Error();
        return id;
    } catch {
        throw Error(
            written
                ? '密钥已写入，但无法确认默认项。请到酒馆 API 连接核对后再使用。'
                : '无法保存，请检查酒馆的连接和密钥管理功能。',
        );
    } finally {
        saving = false;
    }
}
