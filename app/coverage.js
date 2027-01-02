import { shareTriggers } from '../domain/trigger-dictionary.js';
import { compactTriggers, triggerInstruction } from '../domain/trigger-products.js';
import { incremental } from './incremental.js';
import { auditBatches, adaptiveLimit } from './material-batches.js';
import { checkSourceSize, checkSize, limits } from './capacity.js';
import { recovery, overviewReceipt } from './recovery.js';
import { RequestError } from '../domain/request-error.js';
import { reportInstruction } from '../domain/explanation.js';
import { InspectionInputError, requireCompleteInput } from './inspection-input.js';
import {
    auditEvidence,
    missingRules,
    repairRules,
    auditMessages,
    auditVerdict,
    taskGuidance,
} from '../domain/audit.js';
import {
    fillContext,
    reviewBatchSize,
    focusedMessages,
    reviewQueue,
    reviewContext,
    combineReview,
} from '../domain/focus.js';
import { inventory, coverageMessages, validateRow, passages } from '../domain/coverage.js';
import { assess } from '../domain/assessment.js';
import { applyPolicy } from '../domain/policy.js';
import { budget } from './runner.js';

const FULL_OUTPUT = 32768;
const FILL_OUTPUT = 16384;
const TOTAL_OUTPUT = 262144;

export function coveragePlan(report, focused = false) {
    if (focused) requireCompleteInput(report);
    if (!focused) checkSourceSize(report, 'focused');
    const units = inventory(report);
    if (!focused) checkSize(units.length, limits.units, 'units');
    const compacted =
        focused && report.index.sources.reduce((n, s) => n + s.fragment.text.length, 0) > limits.focused
            ? compactTriggers(units)
            : 0;
    const length = JSON.stringify(units.map((u) => u.data)).length;
    if (!units.length) throw new InspectionInputError('没有可检查的正文，未发起请求。');
    if (!focused) checkSize(length, limits.focused);
    const batches = focused
        ? auditBatches(
              units,
              limits.focused - 16000,
              adaptiveLimit(units.length, length, compacted, limits.units),
          )
        : null;
    const extra = focused ? Math.min(6, Math.ceil(units.length / reviewBatchSize)) : 0;
    const requests = Math.min(40, 5 + Math.ceil(units.length / 4) + extra + Number(focused));
    const rounds = batches?.length ?? 1;
    const first = Math.min(FULL_OUTPUT, Math.max(8192, units.length * 336, Math.ceil(length / 10)));
    return {
        mode: focused ? 'focused' : 'coverage',
        extra,
        reviewLimit: extra * reviewBatchSize,
        units,
        batches,
        compacted,
        requests: requests + rounds - 1,
        first,
        fill: FILL_OUTPUT,
        chars:
            (batches
                ? batches.reduce((n, b) => n + b.size + 16000, 0) + 2 * limits.focused
                : length + 16000) +
            (requests - 1) * 84000,
        output:
            Math.min(TOTAL_OUTPUT, first + (requests - 1) * FILL_OUTPUT) +
            (batches ? (rounds + 1) * first : 0),
    };
}

export function remainingReviews({ review }) {
    const verified = new Set(review.verified);
    return review.selected.filter((id) => !verified.has(id));
}

// An explicit review-only approval permits exactly one pass through pending IDs.
export function reviewPlan(audit, state) {
    const targets = remainingReviews(state);
    if (!targets.length) throw new InspectionInputError('没有需要恢复的疑点复核。');
    const requests = Math.ceil(targets.length / reviewBatchSize);
    return {
        ...audit,
        only: 'review',
        targets,
        requests,
        chars: Math.min(audit.chars, requests * 84000),
        output: requests * audit.fill,
    };
}

// Invalid or duplicated rows stay in the work queue. Never trust model-supplied totals.
function readReceipt(reply) {
    const c = reply?.choices?.[0];
    if (c?.finish_reason !== 'stop' || c.message?.refusal) return;
    try {
        return JSON.parse(c.message?.content);
    } catch {
        return;
    }
}

function accept(response, targets, rules, done, repair, focused = false) {
    const rows = response?.rows;
    if (!Array.isArray(rows)) return;
    const unique = new Map();
    for (const row of rows) {
        if (Array.isArray(row)) unique.set(row[0], unique.has(row[0]) ? null : row);
    }
    for (const unit of targets) {
        try {
            const row = unique.get(unit.id);
            const checked = validateRow(unit, row, rules, repair, focused);
            done.set(unit.id, checked);
        } catch {
            /* Only this unit needs a new citation. */
        }
    }
}

function context(units, targets) {
    const ids = new Set(targets.map((u) => u.id));
    for (const u of units)
        if (u.kind === 'task' && (ids.has(u.id) || u.data.prompts.some((id) => ids.has(id)))) {
            ids.add(u.id);
            for (const id of u.links) ids.add(id);
        }
    return units.filter((u) => ids.has(u.id) || u.data.fields?.some(([field]) => field === 'description'));
}

// Bound to one immutable scan. Findings retain fragment identity, so the owner
// must keep the original report and plan together for the life of a checkpoint.
export function auditState() {
    return {
        done: new Map(),
        initial: 0,
        verdict: null,
        globalHits: [],
        truncated: new Set(),
        review: { selected: [], verified: [], changes: [], disagreements: [] },
        rulesRepaired: false,
        notes: [],
        guideBase: null,
    };
}

export async function coverageAnalysis({
    report,
    plan,
    route,
    rules,
    signal,
    progress = () => {},
    policy,
    timeout = 240000,
    brief,
    checkpoint = auditState(),
    beforeAttempt,
}) {
    const { units } = plan,
        meter = budget(plan),
        { done, review, globalHits, truncated } = checkpoint,
        gaps = [...report.gaps];
    const missing = () => units.filter((u) => !done.has(u.id));

    const focused = plan.mode === 'focused';
    const reviewOnly = plan.only === 'review';
    const session = recovery({
        route,
        signal,
        timeout,
        progress,
        meter,
        plan,
        retries: reviewOnly ? 0 : 2,
        beforeAttempt,
    });
    let stopped = false;
    // A damaged global receipt need not invalidate independently verified rows.
    // Repair just the global labels under the next explicit authorization.
    const repairGlobal = !plan.batches && checkpoint.initial > 0 && !checkpoint.verdict;

    const reuse = incremental(plan.batches && route.memory, done);
    const fillMaterial = focused ? fillContext : context;
    const fits = (material) =>
        JSON.stringify(focused ? passages(material).materials : material.map((u) => u.data)).length <= 72000;
    async function ask(messages, stage, targets = [], owner) {
        messages = messages.map((m) =>
            m.role === 'system'
                ? {
                      ...m,
                      content: reportInstruction(
                          m.content + (plan.compacted ? triggerInstruction : ''),
                          route.reportLanguage,
                      ),
                  }
                : m,
        );
        if (plan.compacted) messages = shareTriggers(messages);
        const first = stage === 'overview';
        const length = messages.reduce((n, m) => n + m.content.length, 0);
        if ((plan.batches || plan.compacted) && length > limits.focused)
            throw Error('分批请求超过上限，请减少雷点或选材。');
        const max = first ? plan.first : Math.min(plan.fill, plan.output - meter.usage.output);
        if (max < 1024) throw Error('输出预算不足，检查未完成');

        const body = { model: route.model, temperature: 0, stream: false, messages, max_tokens: max };
        if (route.thinking) {
            // Large overviews reserve space for the checklist. A failed repair must not affect siblings.
            const think =
                first || !targets.length ? length <= 90000 : !targets.every((t) => truncated.has(t.id));
            body.thinking = { type: think ? 'enabled' : 'disabled' };
        }
        const request = () =>
            session.send(stage, body, { validate: first && focused ? overviewReceipt : undefined });
        return owner ? reuse.request(owner, first, body, signal, request) : request();
    }
    async function send(material, targets, first, second = null) {
        const repair = first && !focused ? null : (second ?? passages(material));
        const messages =
            focused && first
                ? auditMessages(repair, targets, rules)
                : focused
                  ? focusedMessages(material, targets, rules, repair, !!second, taskGuidance)
                  : coverageMessages(material, targets, rules, repair);
        if (first && focused && brief) messages[0].content += brief.instruction;
        const receipt = first ? reuse.begin(targets) : second ? null : reuse.owner(targets[0]);
        const reply = await ask(messages, first ? 'overview' : second ? 'review' : 'fill', targets, receipt);
        if (!first) {
            for (const t of targets) {
                if (reply.choices?.[0]?.finish_reason === 'length') truncated.add(t.id);
                else truncated.delete(t.id);
            }
        }
        const response = first && focused ? reply : readReceipt(reply);
        if (!second) {
            const before = done.size;
            accept(response, targets, rules, done, repair, focused);
            if (!first) {
                session.stalled(done.size > before);
                if (done.size > before) reuse.commit(receipt);
            }
            if (focused && first) {
                try {
                    const verdict = auditVerdict(response, repair, rules);
                    if (plan.batches) {
                        const pending = missingRules(rules, verdict, verdict.findings);
                        if (pending.length) {
                            const repaired = await repairRules(repair, pending, (messages) =>
                                ask(messages, 'fill', [], receipt),
                            );
                            globalHits.push(...repaired);
                        }
                        reuse.commit(receipt);
                    } else checkpoint.verdict = verdict;
                    globalHits.push(...verdict.findings);
                    brief?.collect(response?.notes, repair.spans);
                } catch (error) {
                    if (plan.batches) {
                        signal.throwIfAborted();
                        if (error instanceof RequestError) throw error;
                        throw new InspectionInputError('分批标签核对未完成，已保留已验证的批次。');
                    }
                    gaps.push('全局判定或引用无效，已保留逐项证据');
                }
            }
            return;
        }
        const verified = new Map();
        accept(response, targets, rules, verified, repair, true);
        session.stalled(verified.size > 0);
        for (const [id, next] of verified) {
            const prev = done.get(id);
            const merged = combineReview(prev, next);
            review.verified.push(id);
            if (prev.type !== next.type)
                review.disagreements.push({ id, initial: prev.type, second: next.type });
            if (
                prev.type !== merged.type ||
                prev.hits.length !== merged.hits.length ||
                prev.hits.some((h, i) => merged.hits[i] !== h)
            )
                review.changes.push(id);
            done.set(id, merged);
        }
    }
    async function completeRows() {
        if (plan.batches && !checkpoint.verdict) {
            // Move the cursor only after both the batch verdict and its citations were validated.
            for (let i = checkpoint.nextBatch ?? 0; i < plan.batches.length; i++) {
                const { material, targets } = plan.batches[i];
                await send(material, targets, true);
                checkpoint.nextBatch = i + 1;
                checkpoint.initial = done.size;
            }
            checkpoint.verdict = { clear: [], hits: [] };
            checkpoint.rulesRepaired = true;
        } else if (!checkpoint.verdict && !repairGlobal) {
            await send(units, units, true);
            checkpoint.initial = done.size;
        }
        for (const size of [6, 2, 1]) {
            const todo = missing()
                .filter((u) => u.sources.length)
                .sort((a, b) => Number(b.kind === 'task') - Number(a.kind === 'task'));
            while (todo.length) {
                if (focused && meter.usage.calls >= plan.requests - plan.extra - 1) break;
                signal.throwIfAborted();
                let n = Math.min(size, todo.length);
                // Isolate repairs so an unrelated batch edit cannot invalidate their context.
                while (n > 1 && todo.slice(0, n).some((u) => reuse.owner(u) !== reuse.owner(todo[0]))) n--;
                let targets = todo.slice(0, n),
                    material = fillMaterial(units, targets);
                while (n > 1 && !fits(material)) {
                    targets = todo.slice(0, --n);
                    material = fillMaterial(units, targets);
                }
                todo.splice(0, n);
                if (fits(material)) await send(material, targets, false);
            }
        }
    }
    async function reviewPending() {
        if (!reviewOnly) {
            const candidates = reviewQueue(units, done, globalHits, rules, plan.batches);
            // A confirmed review can change priority. Preserve its original slot
            // and never re-enqueue a target that has already passed validation.
            const selectedIds = new Set(review.selected);
            for (const u of candidates) if (selectedIds.size < plan.reviewLimit) selectedIds.add(u.id);
            review.selected = [...selectedIds];
            review.skipped = candidates.filter((u) => !selectedIds.has(u.id)).length;
        }
        const byId = new Map(units.map((u) => [u.id, u]));
        const selected = review.selected.map((id) => byId.get(id));
        const queue = (reviewOnly ? plan.targets : remainingReviews(checkpoint)).map((id) => byId.get(id));
        while (queue.length) {
            signal.throwIfAborted();
            const targets = queue.splice(0, reviewBatchSize);
            await send([], targets, false, reviewContext(units, targets, done));
        }
        if (reviewOnly) return;
        // Repack failed citations, then isolate at most one batch of remaining
        // failures. Never spend a retry slot on a previously verified target.

        const failedBatch = () =>
            selected.filter((u) => !review.verified.includes(u.id)).slice(0, reviewBatchSize);
        const retry = failedBatch();
        if (retry.length && meter.usage.calls < plan.requests) {
            signal.throwIfAborted();
            await send([], retry, false, reviewContext(units, retry));
            if (selected.length > reviewBatchSize) {
                for (const target of failedBatch()) {
                    if (meter.usage.calls >= plan.requests) break;
                    signal.throwIfAborted();
                    await send([], [target], false, reviewContext(units, [target]));
                }
            }
        }
    }
    try {
        if (!reviewOnly) await completeRows();
        if (focused) await reviewPending();
    } catch (e) {
        signal.throwIfAborted();
        stopped = true;
        gaps.push(e.message);
    }
    signal.throwIfAborted();
    if (review.selected.length !== review.verified.length) gaps.push('部分疑点复核未通过，已保留初审证据');
    const remaining = missing().map((u) => u.id);
    if (remaining.length) gaps.push('仍有 ' + remaining.length + ' 项证据未验证');
    const { verdict, initial } = checkpoint;
    if ((verdict || repairGlobal) && !stopped && !checkpoint.rulesRepaired) {
        const missing = repairGlobal
            ? rules
            : missingRules(rules, verdict, auditEvidence(globalHits, done.values()));
        if (missing.length && reviewOnly) {
            review.ruleRetry = missing.map((r) => r.id);
            gaps.push('全局标签核对未完成，保留已验证证据');
        } else if (missing.length) {
            review.ruleRetry = missing.map((r) => r.id);
            try {
                signal.throwIfAborted();
                const repaired = await repairRules(passages(units), missing, (messages) =>
                    ask(messages, 'fill'),
                );
                globalHits.push(...repaired);
                checkpoint.rulesRepaired = true;
            } catch (error) {
                signal.throwIfAborted();
                if (error instanceof RequestError) gaps.push(error.message);
                gaps.push('全局标签核对未完成，保留已验证证据');
            }
        }
    }
    const hits = [],
        seen = new Set();
    for (const h of auditEvidence(globalHits, done.values())) {
        const key = JSON.stringify([h.rule.id, h.ref, h.start, h.end, h.state, h.scope, h.impact]);
        if (!seen.has(key)) {
            seen.add(key);
            hits.push(h);
        }
    }

    const rows = units.map((u) => ({
        id: u.id,
        kind: u.kind,
        type: done.get(u.id)?.type,
        flags: [...u.flags],
        dismissed: done.get(u.id)?.dismissed ?? [],
        rules: done.get(u.id)?.hits.map((h) => h.rule.id) ?? [],
        prompts: u.data.prompts,
        gated: u.data.gated,
        manual: u.data.manual,
        uid:
            u.kind === 'entry' && /^\d+$/.test(u.sources[0].fragment.uid)
                ? u.sources[0].fragment.uid
                : undefined,
    }));
    const result = assess({ hits, gaps, semantic: { total: units.length, reviewed: done.size } });
    return applyPolicy(
        {
            ...result,
            coverage: { initial, remaining, rows, ...(focused ? { review: structuredClone(review) } : {}) },
            reviewed: done.size,
            usage: meter.usage,
            reasons: [],
        },
        policy,
    );
}
