import { RequestError, checkRefusal } from '../domain/request-error.js';
// Use the host's isolated text completion service. Do not call generate(), inject chat history or run tools.
export async function textRoute(
    ctx,
    readModel = async (settings) => {
        const api = await import(new URL('scripts/textgen-settings.js', document.baseURI).href);
        return api.getTextGenModel(settings);
    },
) {
    const settings = ctx.textCompletionSettings;
    const type = settings?.type;
    const service = ctx.TextCompletionService;
    if (!type || !service?.processRequest || !ctx.getTextGenServer)
        throw Error('此酒馆版本未提供文本补全接口');
    const server = ctx.getTextGenServer(type);
    let name,
        origin = '';
    try {
        name = await readModel(settings);
        if (server) origin = ' · ' + new URL(server).origin;
    } catch {
        throw Error('请检查酒馆文本补全的地址和模型');
    }
    const model = name || 'server-default';
    return {
        title: '酒馆 · 文本补全 / ' + type + ' · ' + model + origin,
        model,
        thinking: false,
        identity: JSON.stringify(['text', type, model, server]),
        async client({ messages, temperature, max_tokens }, signal) {
            const reply = await service.processRequest(
                {
                    api_type: type,
                    api_server: server,
                    model: name || undefined,
                    stream: false,
                    temperature,
                    max_tokens,
                    prompt: messages.map((m) => m.role + '\n' + m.content).join('\n\n') + '\n\nassistant\n',
                },
                {},
                false,
                signal,
            );
            if (reply?.error || reply?.quota_error) throw RequestError.provider(reply);
            checkRefusal(reply);
            const first = reply?.choices?.[0];
            const content =
                first?.text ?? first?.message?.content ?? reply?.results?.[0]?.text ?? reply?.response;
            if (typeof content !== 'string' || !content.trim())
                throw new RequestError('文本补全未返回有效内容。');
            return {
                choices: [
                    {
                        message: { content },
                        finish_reason: first?.finish_reason ?? reply.done_reason ?? 'stop',
                    },
                ],
                usage: reply.usage,
            };
        },
    };
}
