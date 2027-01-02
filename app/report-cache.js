import { fingerprint } from './checkpoint.js';
import { rating } from '../domain/rating.js';

// Bump for changes to scoring, prompt semantics, source packing or snapshot format.
export const reportVersion = 'M16.3-v1';
const ttl = 30 * 86400000;
const maxDetails = 120000;
const maxHistoryChars = 2000000;

// Hash one saved source at a time. Do not retain the original JSON after the scan.
export function captureSources(reader) {
    const versions = [];
    function read(method) {
        return async (id, signal) => {
            const value = await reader[method](id, signal);
            try {
                versions.push(await fingerprint([method, id, value]));
            } catch {
                versions.push(null);
            }
            return value;
        };
    }
    return { reader: { card: read('card'), book: read('book') }, versions };
}
export async function reportKeys({
    selection,
    versions,
    mode,
    rules,
    policy,
    strictness,
    template,
    route,
    locale,
    choice,
    version = reportVersion,
}) {
    try {
        const { avatar, embedded, books } = selection;
        if (!versions?.length || versions.some((v) => !v) || versions.length !== new Set(books).size + 1)
            return {};
        const identity = route.resumeIdentity ?? route.identity;
        if (!identity || !route.model) return {};
        const base = await fingerprint([
            version,
            avatar,
            !!embedded,
            books,
            versions,
            mode,
            rules,
            policy,
            strictness,
            template,
            choice,
            identity,
            route.model,
            route.thinking,
            locale,
        ]);
        return { zh: await fingerprint([base, 'zh']), en: await fingerprint([base, 'en']) };
    } catch {
        return {};
    }
}
export function canReuseScan(result, report, mode) {
    if (report.inputErrors.length || report.gaps.length || result.errors.length || result.decision?.failed)
        return false;
    if (rating(result).level === 'incomplete') return false;
    if (mode === 'avoid') return !!(result.complete || result.decision?.sampled || result.decision?.early);
    if (mode === 'oneshot') return !!result.complete && result.decision?.all !== false;
    const info = result.insights;
    return (
        !!result.complete &&
        !!info &&
        !info.notice &&
        !info.missing &&
        !info.omitted?.some((item) => item.reason !== 'unsupported')
    );
}
export function canReuseAnalysis(result, plan, hasVerdict) {
    return (
        !plan.limited &&
        !result.invalid &&
        !result.partial &&
        !result.negativeFailed &&
        !result.reviewFailed &&
        (!hasVerdict || !!result.status) &&
        !!result.text?.trim() &&
        (!plan.batches || result.completed === plan.batches.length)
    );
}
function retained(rows, now) {
    const list = [];
    let remaining = maxHistoryChars;
    for (const r of rows) {
        if (
            !r ||
            !Number.isFinite(r.time) ||
            r.time > now ||
            now - r.time >= ttl ||
            !['id', 'title', 'avatar', 'verdict', 'details', 'key', 'model'].every(
                (k) => typeof r[k] === 'string',
            ) ||
            r.details.length > maxDetails ||
            typeof r.incomplete !== 'boolean'
        )
            continue;
        remaining -= r.details.length + r.title.length + r.avatar.length + r.verdict.length + r.model.length;
        if (remaining < 0 || list.length === 50) break;
        list.push(r);
    }
    return list;
}
export function reportCache(store, now = Date.now) {
    let failed = !store,
        items = [],
        queue = Promise.resolve();
    function update(change) {
        queue = queue.then(async () => {
            const apply = (rows) => retained(change(retained(rows, now())), now());
            if (store) {
                try {
                    items = await store(apply);
                    failed = false;
                    return;
                } catch {
                    // A later successful read would discard reports saved only in memory.
                    failed = true;
                    store = null;
                }
            }
            items = apply(items);
        });
        return queue;
    }
    return {
        unavailable: () => failed,
        async list() {
            await update((rows) => rows);
            return items.slice();
        },
        async find(keys) {
            if (!keys.zh && !keys.en) return {};
            const list = await this.list();
            return Object.fromEntries(
                Object.entries(keys).map(([lang, k]) => [
                    lang,
                    list.find((r) => k && r.key === k && !r.incomplete),
                ]),
            );
        },
        save(id, { avatar, title, verdict, details, model, key, incomplete }) {
            const tooLong = details.length > maxDetails;
            const entry = {
                id,
                avatar,
                title,
                verdict,
                details: details.slice(0, maxDetails),
                model: model ?? '',
                time: now(),
                incomplete: !!incomplete || tooLong,
                key: incomplete || tooLong ? '' : (key ?? ''),
            };
            return update((rows) => [entry, ...rows.filter((x) => x.id !== id)]);
        },
        remove(id) {
            return update((rows) => rows.filter((r) => r.id !== id));
        },
        clear() {
            return update(() => []);
        },
    };
}
