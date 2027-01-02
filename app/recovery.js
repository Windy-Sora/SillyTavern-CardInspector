import { checkRefusal, RequestError } from '../domain/request-error.js';
import { request, waitForRetry } from './runner.js';

// One instance per scan and route. A retry consumes the same authorization as
// any other attempt, including when a proxy cannot report a billable usage.
export function recovery({
    route,
    signal,
    timeout,
    progress,
    meter,
    plan,
    retries = 0,
    beforeAttempt,
    wait = waitForRetry,
}) {
    let remaining = retries;
    let stalls = 0;
    function stalled(useful) {
        stalls = useful ? 0 : stalls + 1;
        if (stalls >= 2) throw new RequestError('连续两次未获得有效证据，已停止补查。', 'stalled');
    }
    async function send(stage, body, { retryOutput = body.max_tokens, validate } = {}) {
        const length = body.messages.reduce((n, m) => n + m.content.length, 0);
        let payload = body;
        for (let attempt = 0; ; attempt++) {
            signal.throwIfAborted();
            await beforeAttempt?.();
            signal.throwIfAborted();
            meter.charge(length, payload.max_tokens);
            if (attempt) meter.usage.retries++;
            progress(stage, meter.usage.calls, plan.requests);
            try {
                const reply = await request(route.client, payload, signal, timeout, stage);
                meter.record(reply?.usage, payload.max_tokens);
                checkRefusal(reply);
                return validate ? validate(reply) : reply;
            } catch (error) {
                signal.throwIfAborted();
                if (
                    !(error instanceof RequestError) ||
                    !remaining ||
                    !retryOutput ||
                    !meter.fits(length, retryOutput)
                )
                    throw error;
                const malformed = error.kind === 'format';
                if (!error.retryable && !(malformed && validate)) throw error;
                if (malformed && attempt > 0) throw error;
                remaining--;
                const backoff = Math.round(500 * 2 ** attempt * (1 + Math.random() * 0.25));
                progress('retry', meter.usage.calls + 1, plan.requests);
                await wait(Math.max(error.delay ?? 0, backoff), signal);
                payload = { ...body, max_tokens: retryOutput };
            }
        }
    }
    return { send, stalled };
}

// A broken overview is a single failed operation, not a failure per entry.
// Never discard a readable global verdict just because its row list is missing.
export function overviewReceipt(reply) {
    const choice = reply?.choices?.[0];
    if (choice?.finish_reason === 'stop') {
        let data;
        try {
            data = JSON.parse(choice.message?.content);
        } catch {
            /* invalid receipt */
        }
        if (
            (Array.isArray(data?.rows) && data.rows.length) ||
            (Array.isArray(data?.hits) && data.hits.length)
        )
            return data;
    }
    const truncated = ['length', 'max_tokens', 'MAX_TOKENS'].includes(choice?.finish_reason);
    throw new RequestError(
        truncated ? '模型输出达到长度限制，回复被截断。' : '初审未返回可用回执，已停止逐项补查。',
        'format',
    );
}
