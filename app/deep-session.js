import { fingerprint, restoreState, snapshot, unpack } from './checkpoint.js';
import { auditState, coverageAnalysis, remainingReviews, reviewPlan } from './coverage.js';
import { finishAudit, resumeGuide, synthesis } from './insights.js';
import { InspectionInputError } from './inspection-input.js';
import { analysisPlan, analyze } from './pipeline.js';
import { scan } from './scan.js';

// The scan's short display checksum is not a cache key. Compare the exact saved
// JSON, including disabled entries, Ruby setup and ordering of indexed sources.
// This wrapper is used with the uncached host reader, never the picker cache.
function recording(reader, signal) {
    const versions = [];
    function wrap(method) {
        return async (id) => {
            signal.throwIfAborted();
            const data = await reader[method](id, signal);
            signal.throwIfAborted();
            versions.push(JSON.stringify([method, id, data]));
            return data;
        };
    }
    return { versions, reader: { card: wrap('card'), book: wrap('book') } };
}
function scope({ selection, rules, policy, strictness }) {
    return JSON.stringify([selection.avatar, selection.embedded, selection.books, rules, policy, strictness]);
}
function connection(route) {
    return JSON.stringify([
        route.resumeIdentity ?? route.identity,
        route.model,
        route.thinking,
        route.reportLanguage,
    ]);
}
async function revalidate(job, reader, signal) {
    const current = recording(reader, signal);
    try {
        await current.reader.card(job.selection.avatar);
        for (const name of new Set(job.selection.books)) await current.reader.book(name);
    } catch {
        signal.throwIfAborted();
        throw new InspectionInputError('无法核对已保存的材料，未发起请求。');
    }
    if (
        current.versions.length !== job.versions.length ||
        current.versions.some((v, i) => v !== job.versions[i])
    )
        throw new InspectionInputError('角色卡、世界书或后台配置已变化，请重新检查。');
}

function hasCheckpoint(job) {
    return Boolean(job && (job.state.verdict || job.state.initial > 0 || job.state.nextBatch > 0));
}
export function attemptPlan(job, only) {
    const { state, plan } = job;
    if (only === 'review') return reviewPlan(plan.audit, state);
    if (state.guideBase) return { ...synthesis, units: plan.units };
    if (only) throw new InspectionInputError('没有可恢复的玩法解析。');
    return plan;
}

async function executeAttempt(options) {
    const { checkpoint, plan } = options;
    if (plan.only === 'insights') return resumeGuide(checkpoint, options);
    if (plan.only === 'review') {
        const result = await coverageAnalysis(options);
        return finishAudit(result, checkpoint, options);
    }
    return analyze(options);
}

// One active slot. Keep the source and evidence graph together, without
// retaining the model client or UI. Replace only after consent and revalidation.
export function deepSessions(store) {
    let parked,
        warning = store === null,
        writes = Promise.resolve();
    async function load() {
        if (!store) return;
        try {
            const record = await store.read();
            if (!record) return;
            parked = await unpack(record);
            if (!parked) await store.write(null);
        } catch {
            warning = true;
        }
    }
    const ready = load();
    // Queue cancellation behind outstanding commits so a late write cannot
    // resurrect a discarded job. Storage failures never invalidate live evidence.
    function persist() {
        if (!store || parked) return;
        writes = writes.then(async () => {
            try {
                const current = saved;
                const record = hasCheckpoint(current) ? await snapshot(current, info()) : null;
                if (current === saved) await store.write(record);
                warning = false;
            } catch {
                warning = true;
            }
        });
        return writes;
    }

    let saved,
        active = false;
    function info() {
        if (parked) return structuredClone(parked.info);
        if (!hasCheckpoint(saved)) return null;
        return {
            selection: structuredClone(saved.selection),
            verified: saved.state.done.size,
            total: saved.plan.units.length,
            reviewed: saved.state.review.verified.length,
            calls: saved.calls,
            pendingReviews: remainingReviews(saved.state).length,
            guidePending: !!saved.state.guideBase,
        };
    }
    function discard() {
        parked = undefined;
        saved = undefined;
        return persist();
    }
    async function prepare(options, resume = false) {
        const { selection, reader, rules, signal, progress } = options;
        await ready;
        const key = scope(options);
        if (resume && parked) {
            const data = parked;

            const fresh = await prepare(options);
            const restored = await restoreState(fresh, data);
            signal.throwIfAborted();
            if (parked !== data) throw new InspectionInputError('断点无效，请清除后重新检查。');
            saved = restored;
            parked = undefined;
            return saved;
        }
        if (resume) {
            if (!hasCheckpoint(saved) || saved.key !== key)
                throw new InspectionInputError('选材或检查规则已变化，请恢复原设置或重新检查。');
            return saved;
        }
        const capture = recording(reader, signal);
        const report = await scan(
            capture.reader,
            { ...selection, indexed: true, mode: 'focused' },
            rules,
            signal,
            progress,
        );
        const plan = analysisPlan(report, 'focused');
        return {
            report,
            plan,
            selection: structuredClone(selection),
            key,
            versions: capture.versions,
            state: auditState(),
            calls: 0,
        };
    }
    async function run(job, options) {
        await ready;
        await writes;
        if (!store?.exclusive) return execute(job, options);
        const conflict = () => {
            throw new InspectionInputError('其他页面正在检查或已更新断点，请刷新后重试。');
        };
        let started = false;
        try {
            return await store.exclusive(() => {
                started = true;
                return execute(job, options);
            }, conflict);
        } catch (e) {
            if (started || e instanceof InspectionInputError) throw e;
            warning = true;
            return execute(job, options);
        }
    }
    async function execute(job, options) {
        const {
            reader,
            route,
            rules,
            policy,
            signal,
            progress = () => {},
            paused = () => false,
            timeout,
        } = options;
        signal.throwIfAborted();

        if (job.key !== scope(options))
            throw new InspectionInputError('选材或检查规则已变化，请恢复原设置或重新检查。');
        const identity = connection(route);
        const mismatch = job.routeHash
            ? job.routeHash !== (await fingerprint(identity))
            : job.connection && job.connection !== identity;
        if (mismatch || ((job.connection || job.routeHash) && saved !== job))
            throw new InspectionInputError('连接、模型或报告语言已变化，请恢复原设置或重新检查。');
        if (active) throw new InspectionInputError('已有深度审查正在运行。');
        const plan = attemptPlan(job, options.only);
        active = true;
        const stop = new AbortController();
        const combined = AbortSignal.any([signal, stop.signal]);
        let accepted = false;
        try {
            await revalidate(job, reader, signal);
            signal.throwIfAborted();
            job.connection = identity;
            parked = undefined;
            saved = job;
            accepted = true;
            const reused = job.state.done.size;
            const previousCalls = job.calls;
            const result = await executeAttempt({
                report: job.report,
                plan,
                checkpoint: job.state,
                rules,
                policy,
                route,
                signal: combined,
                timeout,
                async beforeAttempt() {
                    if (store) await persist();
                    if (paused()) stop.abort();
                },
                progress(stage, n, total) {
                    if (stage !== 'retry') job.calls++;
                    progress(stage, n, total, info());
                },
            });
            signal.throwIfAborted();
            const pending =
                (!job.state.verdict && !job.state.rulesRepaired) ||
                result.coverage.remaining.length ||
                result.coverage.review.verified.length < result.coverage.review.selected.length ||
                (result.coverage.review.ruleRetry && !job.state.rulesRepaired);
            if (!job.state.guideBase && (result.complete || !hasCheckpoint(job) || !pending))
                saved = undefined;
            return { ...result, reused, previousCalls };
        } catch (error) {
            signal.throwIfAborted();
            if (stop.signal.aborted) return null;
            throw error;
        } finally {
            if (saved === job && !hasCheckpoint(job)) saved = undefined;
            if (accepted && store) await persist();
            active = false;
        }
    }
    return { ready, storageFailed: () => warning, info, discard, prepare, run };
}
