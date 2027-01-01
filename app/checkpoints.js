// Per-panel LRU. No persistent data or global route registry.
export function checkpoints() {
    const entries = new Map();
    let scope;
    let epoch = 0;
    function clear() {
        epoch++;
        entries.clear();
        scope = undefined;
    }
    function open(route, selection) {
        const identity = JSON.stringify([route.identity, route.model, route.thinking, selection]);
        if (scope !== identity) {
            clear();
            scope = identity;
        }
        const generation = epoch;
        return {
            get(key) {
                if (epoch !== generation) return;
                const value = entries.get(key);
                if (value) {
                    entries.delete(key);
                    entries.set(key, value);
                }
                return value;
            },
            put(key, value) {
                if (epoch !== generation || JSON.stringify(value).length > 48000) return;
                entries.set(key, value);
                if (entries.size > 64) entries.delete(entries.keys().next().value);
            },
        };
    }
    return { open, clear };
}
