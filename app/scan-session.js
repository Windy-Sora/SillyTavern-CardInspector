import { fingerprint } from './checkpoint.js';

// Connection details stay in memory. Neither the trust grant nor receipts survive panel disposal.
export function connectionKey(route, choice) {
    if (!route.identity || route.identity === 'preview' || !route.model) return null;
    return JSON.stringify([choice, route.identity, route.resumeIdentity, route.model, route.thinking]);
}

export function quickGrant() {
    let key,
        limit,
        remaining = 0;
    function clear() {
        key = null;
        remaining = 0;
    }
    return {
        clear,
        get remaining() {
            return remaining;
        },
        get limit() {
            return limit;
        },
        grant(identity, tokens) {
            if (!identity || !Number.isSafeInteger(tokens) || tokens < 1 || tokens > 20000)
                throw RangeError();
            key = identity;
            limit = tokens;
            remaining = 5;
        },
        use(identity, plan, stats) {
            if (identity !== key) {
                clear();
                return false;
            }
            if (
                !remaining ||
                plan.mode !== 'avoid' ||
                plan.requests > 2 ||
                plan.output > 6144 ||
                plan.chars > 25000 ||
                !stats ||
                stats.blocked ||
                !Number.isSafeInteger(stats.tokens) ||
                stats.tokens < 1 ||
                stats.tokens > limit
            )
                return false;
            remaining--;
            return true;
        },
    };
}

// Store parsed, validated batch receipts, never fragments or model credentials.
// Budget and usage meters charge only actual calls. Replayed rows are validated again.
export function batchMemory() {
    const items = new Map();
    let size = 0;
    return {
        async key(scope, body) {
            if (!scope) return null;
            try {
                return await fingerprint([scope, body]);
            } catch {
                return null;
            }
        },
        read(key) {
            const raw = items.get(key);
            return raw ? JSON.parse(raw) : null;
        },
        write(key, value) {
            if (!key) return;
            const raw = JSON.stringify(value);
            if (raw.length > 160000) return;
            if (items.has(key)) {
                size -= items.get(key).length;
                items.delete(key);
            }
            while (items.size >= 32 || size + raw.length > 2000000) {
                const oldest = items.keys().next().value;
                size -= items.get(oldest).length;
                items.delete(oldest);
            }
            items.set(key, raw);
            size += raw.length;
        },
        clear() {
            items.clear();
            size = 0;
        },
    };
}
