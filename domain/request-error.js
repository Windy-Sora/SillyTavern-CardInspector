// Only application-defined messages may cross into the report. Never echo
// provider bodies, credentials, or raw parser errors.
export class RequestError extends Error {
    static http(status) {
        const hints = {
            401: '密钥无效或已过期',
            403: '当前密钥没有访问权限',
            413: '提交内容过大',
            429: '请求过于频繁或额度不足',
        };
        return new RequestError('HTTP ' + status + ' · ' + (hints[status] ?? '接口请求失败'));
    }
}
