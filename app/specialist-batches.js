import { usesEvidence, usesVerdict, splitVerdict } from '../domain/specialist-templates.js';
export function combineReports(parts, spec, total = parts.length) {
    const reports = usesVerdict(spec) && !usesEvidence(spec) ? parts.map((p) => splitVerdict(p.text)) : parts;
    const partial =
        parts.some((p) => p.missing) ||
        parts.length !== total ||
        reports.some((r) => r.invalid || r.partial || (usesVerdict(spec) && !r.status));
    const strongest = ['present', 'optional', 'unclear', 'absent'].find((s) =>
        reports.some((r) => r.status === s),
    );
    const invalid = partial && (!strongest || strongest === 'absent');
    return {
        negative: parts.some((p) => p.negative),
        negativeFailed: parts.some((p) => p.negativeFailed),
        completed: parts.filter((p) => !p.missing).length,
        total,
        status: invalid ? null : strongest,
        partial,
        invalid,
        text: reports
            .map((r, i) => (parts[i].missing ? '' : '### ' + (i + 1) + ' / ' + total + '\n' + (r.text ?? '')))
            .join('\n\n'),
        tokens: parts.every((p) => p.tokens != null) ? parts.reduce((n, p) => n + p.tokens, 0) : null,
        corrected: parts.some((p) => p.corrected),
    };
}

function fatal(error) {
    return error.kind === 'quota' || error.kind === 'refusal' || [401, 403, 404, 429].includes(error.status);
}

// Only a user action can replace a failed slot. Keep the original packet,
// including its source snapshot, and never resend successful siblings.
export async function runBatches(plan, signal, progress, send, review) {
    const slots = plan.batches.map(() => ({ missing: true, invalid: true, text: '', tokens: 0 }));
    for (const [i, batch] of plan.batches.entries()) {
        signal.throwIfAborted();
        progress(i + 1, slots.length);
        try {
            slots[i] = await send(batch, signal);
        } catch (error) {
            signal.throwIfAborted();
            slots[i].tokens = error.tokens ?? null;
            if (fatal(error)) {
                if (i === 0) throw error;
                break;
            }
        }
    }
    function snapshot(parts) {
        const report = combineReports(parts, plan.spec);
        const actions = [];
        for (const [i, part] of parts.entries()) {
            const local = !!part.review;
            if (!local && !part.missing && !part.invalid && !part.partial) continue;
            const batch = plan.batches[i];
            const budget = local ? part.review : batch;
            const requests = local || !batch.negative ? 1 : 2;
            actions.push({
                index: i + 1,
                local,
                requests,
                chars: budget.chars + (requests === 2 ? batch.negative.chars : 0),
                async run(s) {
                    s.throwIfAborted();
                    const next = local ? await review(part, s) : await send(batch, s);
                    s.throwIfAborted();
                    const copy = parts.slice();
                    if (local) copy[i] = next;
                    else {
                        // Never replace an established hit with a weaker retry.
                        const rank = (value) =>
                            ['absent', 'unclear', 'optional', 'present'].indexOf(value.status);
                        const keep = rank(part) > rank(next) || (!next.status && part.text);
                        copy[i] = {
                            ...(keep ? part : next),
                            tokens:
                                part.tokens == null || next.tokens == null ? null : part.tokens + next.tokens,
                        };
                    }
                    return snapshot(copy);
                },
            });
        }
        return { ...report, actions };
    }
    return snapshot(slots);
}
