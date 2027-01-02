import { InspectionInputError, requireCompleteInput } from './inspection-input.js';
import { inventory } from '../domain/coverage.js';
import { quickPlan, quickAnalysis } from './quick-scan.js';
import { assess } from '../domain/assessment.js';
import { coverageAnalysis, coveragePlan } from './coverage.js';
import { decisionPacket, decisionMessages, decide, byCategory } from '../domain/decision.js';
import { recovery } from './recovery.js';
import { RequestError } from '../domain/request-error.js';
import { budget } from './runner.js';

export function decisionPlan(report, mode) {
    if (mode === 'avoid') return quickPlan(report);
    if (mode === 'oneshot') {
        requireCompleteInput(report);
        const probe = { requests: 1, chars: 560000, output: 16384 };
        // Reject obviously oversized inputs before allocating numbered passages.
        const textLength = report.index.sources.reduce(
            (total, source) => total + source.fragment.text.length,
            0,
        );
        if (textLength > probe.chars)
            throw new InspectionInputError('正文超过 560000 字符，未发起请求。请减少选材。');
        const units = inventory(report);
        if (!units.length) throw new InspectionInputError('没有可检查的正文，未发起请求。');
        return { mode, units, probe, ...probe };
    }
    const fallback = coveragePlan(report, true);
    const probe = { requests: 1, chars: 64000, output: 8192 };
    return {
        ...fallback,
        mode,
        fallback,
        probe,
        requests: fallback.requests + 1,
        chars: fallback.chars + probe.chars,
        output: fallback.output + probe.output,
    };
}
export async function decisionAnalysis({
    report,
    plan,
    route,
    rules,
    signal,
    policy,
    timeout,
    progress = () => {},
}) {
    if (plan.mode === 'avoid')
        return quickAnalysis({ report, plan, route, rules, signal, policy, timeout, progress });
    const single = plan.mode === 'oneshot';
    const packet = decisionPacket(plan.units, report.hits, single ? Infinity : undefined);
    const messages = decisionMessages(packet, rules, plan.mode, null, route.reportLanguage);
    const meter = budget(plan.probe);
    const size = messages.reduce((n, m) => n + m.content.length, 0);
    const incomplete = (message) => ({
        ...assess({ hits: [], gaps: [...report.gaps, message] }),
        usage: meter.usage,
        reasons: [],
        reviewed: 0,
    });
    if (single) {
        if (report.inputErrors?.length || packet.partial || !packet.spans.size)
            return incomplete('所选材料未能完整读取，未发起请求。');
        if (size > plan.probe.chars) return incomplete('完整输入超过字符上限，未发起请求。请减少选材。');
    }
    let result;
    if (size <= plan.probe.chars && packet.spans.size) {
        signal.throwIfAborted();

        const stage = single ? 'oneshot' : 'probe';

        const body = {
            model: route.model,
            messages,
            temperature: 0,
            stream: false,
            max_tokens: plan.probe.output,
        };
        let reply;
        try {
            reply = await recovery({ route, signal, timeout, progress, meter, plan }).send(stage, body);
        } catch (error) {
            signal.throwIfAborted();
            if (!single) throw error;
            if (error instanceof RequestError) return incomplete(error.message);
            return incomplete('全量请求失败，请检查模型上下文容量、接口或超时设置。未自动重试。');
        }

        if (single && reply?.choices?.[0]?.finish_reason === 'length')
            return incomplete('模型返回被截断，未自动补发。');
        // Malformed model output can trigger a validated audit, never a clean decision.
        try {
            result = decide(reply, packet, rules, plan.mode, report, policy);
        } catch {
            result = null;
        }
    }
    signal.throwIfAborted();
    if (single && !result) return incomplete('模型回复不完整或证据校验失败，未自动补发。');
    if (result) result.usage = meter.usage;
    else {
        result = await coverageAnalysis({
            report,
            plan: plan.fallback,
            route,
            rules,
            signal,
            policy,
            timeout,
            progress: (stage, n) => progress(stage, n + meter.usage.calls, plan.requests),
        });
        for (const [key, value] of Object.entries(meter.usage)) result.usage[key] += value;
        result.decision = { mode: plan.mode, early: false, all: result.complete, fallback: true };
    }
    return byCategory(result, rules);
}
