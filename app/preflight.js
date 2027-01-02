import { shareTriggers } from '../domain/trigger-dictionary.js';
import { triggerInstruction } from '../domain/trigger-products.js';
import { limits } from './capacity.js';
import { sample } from './quick-scan.js';
import { decisionPacket, decisionMessages } from '../domain/decision.js';
import { passages } from '../domain/coverage.js';
import { auditMessages } from '../domain/audit.js';
import { noteInstruction } from '../domain/insights.js';
import { reportInstruction } from '../domain/explanation.js';
import { estimateInput } from './capacity.js';

// Use production packet builders. Keep only the numbers after measuring.
export function firstRequest(plan, report, rules, language) {
    if (plan.only) return null;
    if (plan.mode === 'avoid') {
        const job = sample(plan, report, rules, language);
        return job ? { ...estimateInput(job.messages), sampled: !!job.packet.partial } : { blocked: true };
    }
    if (plan.mode === 'oneshot') {
        const packet = decisionPacket(plan.units, report.hits, Infinity);
        if (packet.partial || !packet.spans.size) return { blocked: true };
        const stats = estimateInput(decisionMessages(packet, rules, plan.mode, null, language));
        return { ...stats, limit: plan.probe.chars };
    }
    if (plan.mode === 'focused') {
        const batch = plan.batches?.[0];
        const messages = auditMessages(
            passages(batch?.material ?? plan.units),
            batch?.targets ?? plan.units,
            rules,
        );
        messages[0].content = reportInstruction(
            messages[0].content + noteInstruction + (plan.compacted ? triggerInstruction : ''),
            language,
        );
        return {
            ...estimateInput(plan.compacted ? shareTriggers(messages) : messages),
            ...(batch || plan.compacted ? { limit: limits.focused } : {}),
        };
    }
    return null;
}
