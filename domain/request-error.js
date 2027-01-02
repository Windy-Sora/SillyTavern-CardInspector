// Only bounded, application-owned diagnostics may reach reports. Never retain
// upstream bodies, URLs, keys or parser messages on these errors.
const transient = new Set([429, 502, 503, 504]);
const hints = {
    401: '密钥无效或已过期',
    403: '当前密钥没有访问权限',
    404: '接口或模型不存在',
    413: '提交内容过大',
    429: '请求过于频繁或额度不足',
    502: '网关响应异常',
    503: '模型服务暂时不可用',
    504: '网关响应超时',
};
function retryDelay(header) {
    if (!header) return 0;
    const seconds = Number(header);
    const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
    return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

export class RequestError extends Error {
    constructor(message, kind = 'provider', retryable = false) {
        super(message);
        this.kind = kind;
        this.retryable = retryable;
    }
    static http(status, header) {
        const delay = retryDelay(header);
        const error = new RequestError(
            'HTTP ' + status + ' · ' + (hints[status] ?? '接口请求失败'),
            'http',
            transient.has(status) && delay <= 5000,
        );
        error.status = status;
        error.delay = delay;
        return error;
    }
    static provider(data, header) {
        const codes = [data?.error?.type, data?.error?.code, data?.code];
        if (
            data?.quota_error === true ||
            codes.some((c) =>
                ['insufficient_quota', 'billing_hard_limit_reached', 'insufficient_balance'].includes(c),
            )
        )
            return new RequestError('接口额度不足。', 'quota');
        if (codes.includes('context_length_exceeded')) return new RequestError('提交内容过大', 'context');
        if (codes.includes('invalid_api_key')) return RequestError.http(401);
        if (codes.includes('model_not_found')) return RequestError.http(404);
        if (codes.includes('content_filter')) return refusal();
        if (codes.includes('rate_limit_exceeded')) return RequestError.http(429, header);
        return new RequestError('模型接口拒绝了请求，请检查密钥、模型和额度。');
    }
    static transport(e) {
        if (e instanceof RequestError) return e;
        if (e instanceof SyntaxError) return new RequestError('接口返回的内容不是有效 JSON。', 'format');
        const network =
            e?.retryable === true ||
            (e instanceof TypeError &&
                /failed to fetch|networkerror|fetch failed|load failed|^offline$/i.test(e.message));
        return new RequestError('模型请求失败，请检查网络和接口连接。', 'network', network);
    }
}
const refusal = () => new RequestError('模型拒绝了这次检查，或回复被内容过滤。', 'refusal');
export function checkRefusal(reply) {
    const choice = reply?.choices?.[0];
    const stops = [
        choice?.finish_reason,
        reply?.stop_reason,
        reply?.done_reason,
        reply?.content?.stop_reason,
        reply?.responseContent?.candidates?.[0]?.finishReason,
    ];
    if (
        reply?.refusal ||
        choice?.message?.refusal ||
        reply?.promptFeedback?.blockReason ||
        reply?.responseContent?.promptFeedback?.blockReason ||
        stops.some((stop) =>
            ['content_filter', 'refusal', 'SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'RECITATION'].includes(
                stop,
            ),
        )
    )
        throw refusal();
}
