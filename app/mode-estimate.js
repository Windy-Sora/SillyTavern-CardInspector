import { scan } from './scan.js';
import { analysisPlan } from './pipeline.js';
import { firstRequest } from './preflight.js';
import { CapacityError } from './capacity.js';
import { timeSlice } from './time-slice.js';

// A convenience heuristic, independent of provider context limits and billing.
export function recommendMode({ avoid, oneshot, focused }, automated) {
    if (automated && focused.tokens && !focused.batches && focused.tokens <= 24000)
        return { mode: 'focused', reason: 'automation' };
    if (avoid.tokens && !avoid.sampled) return { mode: 'avoid', reason: 'fits' };
    if (oneshot.tokens && (!avoid.tokens || oneshot.tokens <= avoid.tokens * 1.6))
        return { mode: 'oneshot', reason: 'coverage' };
    if (avoid.tokens) return { mode: 'avoid', reason: 'budget' };
    if (focused.tokens) return { mode: 'focused', reason: 'split' };
    return null;
}

function measure(report, rules, mode, language) {
    try {
        const plan = analysisPlan(report, mode);
        const stats = firstRequest(plan, report, rules, language);
        if (stats.blocked || stats.chars > stats.limit) return { blocked: true };
        return { ...stats, batches: plan.batches?.length };
    } catch (error) {
        return error instanceof CapacityError ? { blocked: true } : {};
    }
}

// Share a single bounded source pass. Never resolve a route or retain the source index.
export async function estimateModes(reader, selection, rules, language, signal) {
    const report = await scan(reader, { ...selection, indexed: true, mode: 'avoid' }, rules, signal);
    if (report.inputErrors.length || !report.index.sources.length) return null;
    const checkpoint = timeSlice(signal);
    const estimates = {};
    for (const mode of ['avoid', 'oneshot', 'focused']) {
        const wait = checkpoint();
        if (wait) await wait;
        estimates[mode] = measure(report, rules, mode, language);
    }
    const automated = report.index.tasks.some((t) => t.enabled);
    return { estimates, advice: recommendMode(estimates, automated) };
}
