export function deepSeekOptions(thinking) {
    return thinking ? { include_reasoning: thinking.type === 'enabled' } : {};
}
// Only the SillyTavern server reads its saved DeepSeek secret.
export function deepSeek(getContext, send = fetch) {
    return async (body, signal) => {
        const response = await send('/api/backends/chat-completions/generate', {
            method: 'POST',
            headers: getContext().getRequestHeaders(),
            signal,
            body: JSON.stringify({ ...body, chat_completion_source: 'deepseek' }),
        });
        if (!response.ok) throw Error('酒馆模型请求失败 HTTP ' + response.status);
        return response.json();
    };
}
