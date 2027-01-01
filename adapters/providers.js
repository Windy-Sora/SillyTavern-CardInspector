import { providers, cleanConfig, transport } from '../domain/providers.js';
import { deepSeekOptions } from './deepseek.js';
export function explicitRoute(source, input, keys) {
    const { model, keyId, url, format } = cleanConfig(source, input);
    const anonymous = transport(source) === 'custom' && keyId === 'none';
    if (!anonymous && !keys.some((k) => k.id === keyId)) throw Error('所选密钥不可用，请重新选择');
    // A missing secret_id would silently select the active custom key. Never omit it here.
    const fields = {
        chat_completion_source: transport(source),
        secret_id: anonymous ? 'card-inspector-no-key' : keyId,
    };
    if (url) fields.custom_url = url;
    if (source === 'siliconflow') fields.siliconflow_endpoint = 'cn';
    const title = providers[source] + ' · ' + model + (url ? ' · ' + url : '');
    return { model, fields, title, format };
}
export function requestPayload(body, route) {
    const { thinking, ...payload } = body;
    const source = route.fields.chat_completion_source;
    if (source === 'deepseek') Object.assign(payload, deepSeekOptions(thinking));
    const modern =
        route.format === 'modern' ||
        (route.format !== 'classic' &&
            /^(?:openai\/)?(?:o[134](?:-|$)|gpt-(?:5|6)(?:[.\-]|$))/i.test(route.model));
    if (modern && ['openai', 'custom'].includes(source)) {
        delete payload.temperature;
        if (payload.max_tokens != null) {
            payload.max_completion_tokens = payload.max_tokens;
            delete payload.max_tokens;
        }
    }
    if (route.format !== 'classic' && /^kimi-k/i.test(route.model)) delete payload.temperature;
    return { ...payload, ...route.fields };
}
export function modelIds(data) {
    const list = Array.isArray(data) ? data : (data?.data ?? data?.models);
    if (!Array.isArray(list)) throw Error('接口未提供模型列表，可手填模型名');
    const ids = list
        .map((m) => (typeof m === 'string' ? m : (m?.id ?? m?.name)))
        .filter((id) => typeof id === 'string')
        .map((id) => id.trim().replace(/^models\//, ''))
        .filter((id) => id && id.length <= 180 && !/[\r\n]/.test(id));
    if (!ids.length) throw Error('没有可选模型，可手填模型名');
    return [...new Set(ids)].sort();
}
