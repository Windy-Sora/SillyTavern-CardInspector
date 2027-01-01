import { messages, splitTexts, verifyBatch, reconcile } from '../domain/semantic.js';

export const defaults = { model: 'deepseek-flash', requests: 4, chars: 160000, parallel: 1, timeout: 90000 };
const outputLimit = 4096;
const maxBatch = 36000;

export function planReview(report, rules, options = {}) {
    if (report.deep) throw Error('深度审查资料仅供本地分析');
    const settings = { ...defaults, ...options };
    for (const [key, min, max] of [
        ['requests', 1, 30],
        ['chars', 1000, 1000000],
        ['parallel', 1, 3],
        ['timeout', 1, 300000],
    ]) {
        const n = settings[key];
        if (!Number.isInteger(n) || n < min || n > max) throw Error('预算参数超出范围');
    }
    if (typeof settings.model !== 'string' || !/^[\w.:/+-]{1,180}$/.test(settings.model))
        throw Error('模型名称无效');
    const name = report.texts.find((f) => f.path === '/data/name')?.text.slice(0, 100);
    const batches = [];
    const parts = splitTexts(report);
    const build = (group) => ({
        model: settings.model,
        temperature: 0,
        max_tokens: outputLimit,
        stream: false,
        messages: messages(group, rules, name),
    });
    let chars = 0;
    for (let i = 0; i < parts.length && batches.length < settings.requests; ) {
        let group = [],
            size = 0,
            body;
        while (i < parts.length && group.length < 100) {
            const test = build([...group, parts[i]]);
            const length = test.messages.reduce((n, m) => n + m.content.length, 0);
            if (length > Math.min(maxBatch, settings.chars - chars)) break;
            group.push(parts[i++]);
            body = test;
            size = length;
        }
        if (!group.length) break;
        chars += size;
        batches.push({ body, parts: group });
    }
    return {
        settings,
        batches,
        chars,
        output: outputLimit * batches.length,
        total: parts.length,
        report,
        rules,
    };
}

async function request(client, body, parent, ms) {
    parent.throwIfAborted();
    const ctrl = new AbortController();
    const stop = () => ctrl.abort(parent.reason);
    parent.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => ctrl.abort(Error('超时')), ms);
    try {
        const aborted = new Promise((_, reject) =>
            ctrl.signal.addEventListener('abort', () => reject(ctrl.signal.reason), { once: true }),
        );
        let reply;
        try {
            reply = await Promise.race([client(body, ctrl.signal), aborted]);
        } catch {
            throw Error(ctrl.signal.aborted ? '超时或取消' : '模型连接失败，请检查酒馆接口、密钥和模型名');
        }
        const choice = reply?.choices?.[0];
        if (
            !choice ||
            choice.message?.refusal ||
            choice.finish_reason !== 'stop' ||
            typeof choice.message?.content !== 'string'
        )
            throw Error(choice?.finish_reason === 'length' ? '响应被截断' : '拒答或返回状态异常');
        return choice.message.content;
    } finally {
        clearTimeout(timer);
        parent.removeEventListener('abort', stop);
    }
}

// One instance per panel. No text or decisions are persisted.
export function reviewer(client) {
    const cache = new Map();
    let active;
    return async function review(plan, signal, onProgress = () => {}) {
        if (active) active.abort();
        const controller = new AbortController();
        active = controller;
        const combined = AbortSignal.any([signal, controller.signal]);
        const { batches, settings, report, rules } = plan;
        const gaps = [...report.gaps],
            results = [],
            inFlight = new Map();
        let next = 0,
            done = 0,
            reviewed = 0,
            cached = 0,
            requests = 0;
        async function worker() {
            while (next < batches.length) {
                combined.throwIfAborted();
                const i = next++;
                const { body, parts } = batches[i];
                const key = JSON.stringify(body);
                try {
                    let answer = cache.get(key);
                    if (answer) cached++;
                    else {
                        if (!inFlight.has(key)) {
                            requests++;
                            inFlight.set(key, request(client, body, combined, settings.timeout));
                        } else cached++;
                        answer = await inFlight.get(key);
                    }
                    combined.throwIfAborted();
                    const result = verifyBatch(answer, parts, rules);
                    if (result.invalid)
                        gaps.push('第 ' + (i + 1) + ' 批有 ' + result.invalid + ' 条证据无效或不唯一');
                    else {
                        if (cache.size >= 32) cache.delete(cache.keys().next().value);
                        cache.set(key, answer);
                        reviewed += parts.length;
                    }
                    results[i] = result.hits;
                } catch (e) {
                    combined.throwIfAborted();
                    gaps.push('第 ' + (i + 1) + ' 批未完成 · ' + e.message);
                }
                onProgress(++done, batches.length);
            }
        }
        await Promise.all(Array.from({ length: settings.parallel }, worker));
        combined.throwIfAborted();
        if (batches.reduce((n, b) => n + b.parts.length, 0) < plan.total)
            gaps.push('输入或请求预算不足，未覆盖全部片段');
        const hits = reconcile(report.hits, results.flat());
        return { ...report, gaps, hits, semantic: { reviewed, total: plan.total, requests, cached } };
    };
}
