import { cleanConfig, providers } from '../domain/providers.js';

// SillyTavern stores a key only on Save. Preview requests use the same server proxy
// with an explicit header or provider credential, never the active chat secret.
const urls = {
    openai: 'https://api.openai.com/v1',
    deepseek: 'https://api.deepseek.com/v1',
    openrouter: 'https://openrouter.ai/api/v1',
    mistralai: 'https://api.mistral.ai/v1',
    xai: 'https://api.x.ai/v1',
    moonshot: 'https://api.moonshot.ai/v1',
    zai: 'https://api.z.ai/api/paas/v4',
    groq: 'https://api.groq.com/openai/v1',
    siliconflow: 'https://api.siliconflow.cn/v1',
    fireworks: 'https://api.fireworks.ai/inference/v1',
    makersuite: 'https://generativelanguage.googleapis.com',
    claude: 'https://api.anthropic.com/v1',
};
export function previewRoute(source, input, secret, list = false) {
    const { model, format, url } = cleanConfig(source, { ...input, keyId: 'preview' });
    const value = secret.trim();
    if (!value || /\s/.test(value)) throw Error('请填写完整的 API Key');
    const target = url ?? urls[source];
    if (!target) throw Error('暂不支持预览该接口');
    const fields = { secret_id: 'card-inspector-no-key' };
    if (['makersuite', 'claude'].includes(source)) {
        if (list && source === 'claude') throw Error('此接口请手填模型名');
        Object.assign(fields, {
            chat_completion_source: source,
            reverse_proxy: target,
            proxy_password: value,
        });
    } else {
        Object.assign(fields, {
            chat_completion_source: 'custom',
            custom_url: target,
            custom_include_headers: JSON.stringify({ Authorization: 'Bearer ' + value }),
        });
    }
    return { fields, model, format, title: providers[source] + ' · ' + model };
}
