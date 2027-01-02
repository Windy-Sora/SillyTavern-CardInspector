import { coveragePlan, coverageAnalysis, auditState } from './coverage.js';
import { recovery } from './recovery.js';
import { budget } from './runner.js';
import { noteInstruction, notesFrom, insightPacket, readInsights } from '../domain/insights.js';

export const synthesis = Object.freeze({
    only: 'insights',
    mode: 'focused',
    requests: 1,
    chars: 24000,
    output: 6144,
});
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
    const { plan, progress } = options;
    const checkpoint = options.checkpoint ?? auditState();
    const brief = {
        instruction: noteInstruction,
        collect(raw, spans) {
            const notes = notesFrom(raw, spans);
            if (!plan.batches) checkpoint.notes = notes;
            else checkpoint.notes.push(...notes.slice(0, Math.max(1, Math.floor(10 / plan.batches.length))));
        },
    };
    const result = await coverageAnalysis({
        ...options,
        checkpoint,
        plan: plan.audit,
        brief,
        progress: (stage, n) => progress(stage, n, plan.requests),
    });
    return finishAudit(result, checkpoint, options);
}

// Keep the completed verdict separate from this attempt's usage and optional guide.
// A cancelled request must leave the same validated audit available for recovery.
export function finishAudit(result, checkpoint, options) {
    const { notes } = checkpoint;
    if (!result.complete || !notes.length) {
        result.insights = {
            notice: result.complete
                ? '首轮没有可引用的玩法笔记，已跳过解析。'
                : '审查未完成，已跳过玩法解析。',
        };
        return result;
    }
    checkpoint.guideBase = { ...result };
    if (options.plan.only === 'review') {
        result.insights = { notice: '疑点复核已完成，可单独生成玩法解析。' };
        return result;
    }
    return generateGuide(result, checkpoint, options);
}

export function resumeGuide(checkpoint, options) {
    const result = { ...checkpoint.guideBase, usage: budget(synthesis).usage };
    return generateGuide(result, checkpoint, options);
}

async function generateGuide(result, checkpoint, options) {
    const { plan, signal, route, timeout = 240000, progress } = options;
    const { notes } = checkpoint;
    const meter = budget(synthesis);
    try {
        const { messages, sources } = insightPacket(
            notes,
            result,
            plan.units,
            synthesis.chars,
            route.reportLanguage,
        );
        // Synthesis has its own single authorized call, even after audit retries.
        const session = recovery({
            route,
            signal,
            timeout,
            meter,
            plan: synthesis,
            beforeAttempt: options.beforeAttempt,
            progress: (stage) => progress(stage, result.usage.calls + 1, plan.requests),
        });
        const body = {
            model: route.model,
            temperature: 0,
            stream: false,
            messages,
            max_tokens: synthesis.output,
        };
        const reply = await session.send('insights', body);
        const choice = reply.choices?.[0];
        if (choice?.finish_reason !== 'stop' || choice.message.refusal) throw Error('解析未完成');
        const rules = new Map(result.findings.map((h) => [h.rule.id, h.rule.label]));
        result.insights = readInsights(JSON.parse(choice.message.content), sources, rules);
        checkpoint.guideBase = null;
    } catch {
        signal.throwIfAborted();
        result.insights = { notice: '玩法解析未完成，原审查结果已保留。' };
    }
    result.insights.usage = meter.usage;
    for (const [key, value] of Object.entries(meter.usage)) result.usage[key] += value;
    return result;
}
