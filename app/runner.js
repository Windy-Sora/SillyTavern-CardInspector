import { RequestError } from '../domain/request-error.js';
// Dependencies are validated before dispatch. Each wave is bounded, including retry attempts.
export async function execute(tasks, signal, parallel = 2) {
    if (!Number.isInteger(parallel) || parallel < 1 || parallel > 4) throw Error('并发配置无效');
    const pending = new Map(tasks.map((t) => [t.id, t]));
    if (pending.size !== tasks.length) throw Error('任务编号重复');
    const waves = [],
        done = new Set();
    while (pending.size) {
        const ready = [...pending.values()].filter((t) => t.deps.every((id) => done.has(id)));
        if (!ready.length) throw Error('依赖缺失或循环');
        waves.push(ready);
        for (const t of ready) {
            pending.delete(t.id);
            done.add(t.id);
        }
    }
    const stop = new AbortController();
    const combined = AbortSignal.any([signal, stop.signal]);
    const values = new Map();
    try {
        for (const wave of waves) {
            let next = 0;
            async function worker() {
                while (next < wave.length) {
                    combined.throwIfAborted();
                    const task = wave[next++];
                    const result = await task.run(
                        task.deps.map((id) => values.get(id)),
                        combined,
                    );
                    combined.throwIfAborted();
                    values.set(task.id, result);
                }
            }
            await Promise.all(Array.from({ length: Math.min(parallel, wave.length) }, worker));
        }
        return values;
    } finally {
        stop.abort();
    }
}

export function budget({ requests, chars, output }) {
    if (![requests, chars, output].every((n) => Number.isSafeInteger(n) && n > 0)) throw Error('预算无效');
    const usage = { calls: 0, chars: 0, output: 0, inputTokens: 0, outputTokens: 0, missing: 0 };
    return {
        usage,
        charge(length, limit, reserve = 0) {
            if (![length, limit, reserve].every((v) => Number.isSafeInteger(v) && v >= 0))
                throw Error('预算参数无效');
            if (
                usage.calls + 1 + reserve > requests ||
                usage.chars + length > chars ||
                usage.output + limit > output
            )
                throw Error('预算不足，检查未完成');
            usage.calls++;
            usage.missing++;
            usage.chars += length;
            usage.output += limit;
        },
        record(info, reservedOutput) {
            // Sequential callers may return unused completion capacity after a billed response.
            const used = info?.completion_tokens;
            if (
                Number.isSafeInteger(reservedOutput) &&
                reservedOutput > 0 &&
                reservedOutput <= usage.output &&
                Number.isSafeInteger(used) &&
                used >= 0
            )
                usage.output += used - reservedOutput;
            if (!Number.isSafeInteger(info?.prompt_tokens) || !Number.isSafeInteger(info?.completion_tokens))
                return;
            usage.missing--;
            usage.inputTokens += info.prompt_tokens;
            usage.outputTokens += info.completion_tokens;
        },
    };
}

export async function request(client, body, signal, timeout, stage) {
    signal.throwIfAborted();
    const combined = AbortSignal.any([signal, AbortSignal.timeout(timeout)]);
    let cancel;
    try {
        const aborted = new Promise((_, reject) => {
            cancel = () => reject(combined.reason);
            combined.addEventListener('abort', cancel, { once: true });
        });
        const result = await Promise.race([client(body, combined, stage), aborted]);
        combined.throwIfAborted();
        return result;
    } catch (e) {
        signal.throwIfAborted();
        if (combined.aborted || e?.name === 'TimeoutError') throw new RequestError('模型请求超时。');
        if (e instanceof RequestError || e?.retryable) throw e;
        if (e instanceof SyntaxError) throw new RequestError('接口返回的内容不是有效 JSON。');
        throw new RequestError('模型请求失败，请检查网络和接口连接。');
    } finally {
        combined.removeEventListener('abort', cancel);
    }
}
export function waitForRetry(delay, signal) {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', stop);
            resolve();
        }, delay);
        function stop() {
            clearTimeout(timer);
            reject(signal.reason);
        }
        signal.addEventListener('abort', stop, { once: true });
    });
}

// Reserve one slot per remaining mandatory stage, including a potential independent review.
export function dispatcher({ plan, route, progress, timeout }) {
    const meter = budget(plan);
    meter.usage.stages = {};
    function mark(stage, key) {
        const counts = (meter.usage.stages[stage] ??= { calls: 0, cached: 0, validated: 0 });
        counts[key]++;
    }
    function reuse(stage) {
        remaining--;
        mark(stage, 'cached');
    }
    let remaining = plan.required;
    async function send(stage, input, signal) {
        const length = input.reduce((n, m) => n + m.content.length, 0);
        if (length > 36000) throw Error('阶段文本超出单批预算');
        const thinking = stage === 'review' || stage === 'verdict';
        const body = {
            model: route.model,
            stream: false,
            temperature: 0,
            messages: input,
            max_tokens: thinking ? 8192 : 4096,
        };
        if (route.thinking) body.thinking = { type: thinking ? 'enabled' : 'disabled' };
        remaining--;
        for (let attempt = 0; attempt < 2; attempt++) {
            signal.throwIfAborted();
            meter.charge(length, body.max_tokens, remaining);
            mark(stage, 'calls');
            progress(stage, meter.usage.calls, plan.requests);
            try {
                const reply = await request(route.client, body, signal, timeout, stage);
                meter.record(reply?.usage);
                return reply;
            } catch (e) {
                signal.throwIfAborted();
                if (!e.retryable || attempt || meter.usage.calls + remaining >= plan.requests)
                    throw Error(e.retryable ? '临时连接失败' : e.message);
                await waitForRetry(Math.min(5000, Math.max(500, e.delay ?? 500)), signal);
            }
        }
    }
    return { send, reuse, validated: (stage) => mark(stage, 'validated'), usage: meter.usage };
}
