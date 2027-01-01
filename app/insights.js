import { coveragePlan, coverageAnalysis } from './coverage.js';
import { budget, request } from './runner.js';
import { noteInstruction, notesFrom, insightPacket, readInsights } from '../domain/insights.js';

const synthesis = { requests: 1, chars: 24000, output: 6144 };
export function deepPlan(report) {
    const audit = coveragePlan(report, true);
    return {
        ...audit,
        audit,
        requests: audit.requests + synthesis.requests,
        chars: audit.chars + synthesis.chars,
        output: audit.output + synthesis.output,
    };
}

export async function deepAnalysis(options) {
    const { plan, signal, route, timeout, progress } = options;
    let notes = [];
    const brief = {
        instruction: noteInstruction,
        collect(raw, spans) {
            notes = notesFrom(raw, spans);
        },
    };
    const result = await coverageAnalysis({
        ...options,
        plan: plan.audit,
        brief,
        progress: (stage, n) => progress(stage, n, plan.requests),
    });
    if (!result.complete || !notes.length) {
        result.insights = {
            notice: result.complete
                ? '首轮没有可引用的玩法笔记，已跳过解析。'
                : '审查未完成，已跳过玩法解析。',
        };
        return result;
    }
    const meter = budget(synthesis);
    try {
        const { messages, sources } = insightPacket(
            notes,
            result,
            plan.units,
            synthesis.chars,
            route.reportLanguage,
        );
        meter.charge(
            messages.reduce((n, m) => n + m.content.length, 0),
            synthesis.output,
        );
        progress('insights', result.usage.calls + 1, plan.requests);
        const body = {
            model: route.model,
            temperature: 0,
            stream: false,
            messages,
            max_tokens: synthesis.output,
        };
        const reply = await request(route.client, body, signal, timeout, 'insights');
        meter.record(reply.usage, synthesis.output);
        const choice = reply.choices?.[0];
        if (choice?.finish_reason !== 'stop' || choice.message.refusal) throw Error('解析未完成');
        const rules = new Map(result.findings.map((h) => [h.rule.id, h.rule.label]));
        result.insights = readInsights(JSON.parse(choice.message.content), sources, rules);
    } catch {
        signal.throwIfAborted();
        result.insights = { notice: '玩法解析未完成，原审查结果已保留。' };
    }
    result.insights.usage = meter.usage;
    for (const [key, value] of Object.entries(meter.usage)) result.usage[key] += value;
    return result;
}
