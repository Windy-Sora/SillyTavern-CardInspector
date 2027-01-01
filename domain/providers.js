// IDs match SillyTavern's Chat Completion sources and server-side secret groups.
export const gateways = {
    qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    doubao: 'https://ark.cn-beijing.volces.com/api/v3',
    glm: 'https://open.bigmodel.cn/api/paas/v4',
    kimi: 'https://api.moonshot.cn/v1',
    minimax: 'https://api.minimax.cn/v1',
    qianfan: 'https://qianfan.baidubce.com/v2',
    hunyuan: '',
    custom: '',
};
export const transport = (source) => (Object.hasOwn(gateways, source) ? 'custom' : source);
export const providers = {
    custom: '通用 OpenAI 兼容',
    deepseek: 'DeepSeek',
    qwen: '通义千问 · 百炼',
    doubao: '豆包 · 火山方舟',
    glm: '智谱 GLM',
    kimi: 'Kimi · 国内',
    minimax: 'MiniMax · 国内',
    qianfan: '百度千帆',
    hunyuan: '腾讯混元 · TokenHub',
    siliconflow: '硅基流动 · 国内',
    openai: 'OpenAI',
    openrouter: 'OpenRouter',
    makersuite: 'Google Gemini',
    claude: 'Anthropic Claude',
    mistralai: 'Mistral AI',
    xai: 'xAI',
    moonshot: 'Kimi · 国际',
    zai: 'Z.AI',
    groq: 'Groq',
    fireworks: 'Fireworks AI',
};
export function endpoint(value) {
    let url;
    try {
        url = new URL(value.trim());
    } catch {
        throw Error('请填写完整的 API 地址，例如 https://example.com/v1');
    }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
        throw Error('接口地址只允许 HTTP(S)，请移除账号、查询参数和片段。');
    return url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
}
export function cleanConfig(source, input) {
    if (!Object.hasOwn(providers, source)) throw Error('不支持的接口');
    const model = input?.model?.trim();
    if (!model || model.length > 180 || /[\r\n]/.test(model)) throw Error('请填写有效模型名');
    const result = {
        model,
        keyId: input.keyId,
        format: input.format === 'modern' || input.format === 'classic' ? input.format : 'auto',
    };
    if (transport(source) === 'custom') {
        result.url = endpoint(input.url);
        if (result.keyId === 'none') return result;
    }
    if (typeof result.keyId !== 'string' || !result.keyId || result.keyId === 'none')
        throw Error('请明确选择密钥或新增密钥');
    return result;
}
