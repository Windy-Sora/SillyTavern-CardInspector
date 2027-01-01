export async function probe(route, signal) {
    const data = await route.client(
        {
            model: route.model,
            stream: false,
            max_tokens: 256,
            messages: [{ role: 'user', content: 'Reply with just the word OK.' }],
        },
        signal,
    );
    if (data?.choices?.[0]?.message?.refusal) throw Error('模型拒绝了测试请求');
    if (!data?.choices?.[0]?.message?.content?.trim?.()) throw Error('没有收到有效文本');
    return route.title;
}
