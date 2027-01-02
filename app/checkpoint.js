import { InspectionInputError } from './inspection-input.js';

// Bump when row semantics, fragment ordering or prompt contracts change.
const schema = 2;
const lifetime = 7 * 86400000;
export async function fingerprint(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}

// Invalidate only checkpoints whose citation layout actually changed.
function materialVersion(job) {
    if (job.plan?.compacted || job.plan?.batches)
        return fingerprint([
            job.plan.compacted ? 'trigger-dictionary-v1' : 'batches-v1',
            job.plan.batches?.map((b) => b.targets.map((u) => u.id)),
            job.versions,
        ]);
    const grouped = job.report.index.sources.some((s) => s.fragment.triggerBatch);
    return fingerprint(grouped ? ['trigger-batches-v1', job.versions] : job.versions);
}
export async function snapshot(job, info) {
    const refs = new Map(job.report.index.sources.map(({ fragment }, i) => [fragment, i]));
    const { done, truncated, verdict, ...rest } = job.state;
    // Global findings already live in globalHits. Only rule IDs are needed
    // for negative/conflicting receipt reconciliation.
    const receipt = verdict && {
        clear: verdict.clear,
        invalid: [...(verdict.invalid ?? [])],
        hits: verdict.hits.map((h) => ({ rule: h?.rule })),
    };
    // Every citation must point back into the fresh scan, including notes and
    // findings in the saved verdict. Never serialize source or transport objects.
    const state = JSON.stringify(
        { ...rest, verdict: receipt, done: [...done], truncated: [...truncated] },
        (key, value) => {
            if (key !== 'fragment' || value == null) return value;
            if (!refs.has(value)) throw Error('Unmapped citation');
            return refs.get(value);
        },
    );
    const payload = JSON.stringify({
        schema,
        expires: Date.now() + lifetime,
        info,
        state,
        scope: await fingerprint(job.key),
        versions: await materialVersion(job),
        route: job.routeHash ?? (await fingerprint(job.connection)),
    });
    return { payload, checksum: await fingerprint(payload) };
}

export async function unpack(record) {
    if (
        !record ||
        typeof record.payload !== 'string' ||
        (await fingerprint(record.payload)) !== record.checksum
    )
        return null;
    const data = JSON.parse(record.payload);
    if (
        data.schema !== schema ||
        !(data.expires > Date.now()) ||
        !data.info?.selection?.avatar ||
        !Array.isArray(data.info.selection.books)
    )
        return null;
    return data;
}

export async function restoreState(job, data) {
    if (data.scope !== (await fingerprint(job.key)))
        throw new InspectionInputError('选材或检查规则已变化，请恢复原设置或重新检查。');
    if (data.versions !== (await materialVersion(job)))
        throw new InspectionInputError('角色卡、世界书或后台配置已变化，请重新检查。');
    try {
        const state = JSON.parse(data.state, (key, value) => {
            if (key !== 'fragment' || value == null) return value;
            if (!Number.isInteger(value) || !job.report.index.sources[value]) throw Error();
            return job.report.index.sources[value].fragment;
        });
        state.done = new Map(state.done);
        state.truncated = new Set(state.truncated);
        const ids = new Set(job.plan.units.map((u) => u.id));
        if (
            !data.route ||
            ids.size !== data.info.total ||
            state.done.size !== data.info.verified ||
            [...state.done.keys()].some((id) => !ids.has(id)) ||
            state.review.selected.some((id) => !state.done.has(id)) ||
            state.review.verified.some((id) => !state.review.selected.includes(id)) ||
            (!state.verdict && !state.initial && !state.nextBatch)
        )
            throw Error();
        return { ...job, state, routeHash: data.route, calls: data.info.calls };
    } catch {
        throw new InspectionInputError('断点无效，请清除后重新检查。');
    }
}
