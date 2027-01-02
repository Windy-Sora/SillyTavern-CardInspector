import { estimateInput } from './capacity.js';

// One transaction per overview. Follow-ups are replayed only when the exact
// request is reconstructed, then pass through the normal validators again.
export function incremental(memory, done) {
    const owners = new Map();
    return {
        begin(targets) {
            if (!memory) return null;
            const batch = { targets, repairs: {} };
            for (const target of targets) owners.set(target.id, batch);
            return batch;
        },
        owner(unit) {
            return owners.get(unit.id);
        },
        async request(batch, first, body, signal, send) {
            const { cache, use, scope } = memory;
            const key = await cache.key(scope, body);
            signal.throwIfAborted();
            if (!key) return send();
            if (first) {
                batch.key = key;
                const previous = use && cache.read(key);
                if (previous?.overview) {
                    batch.saved = previous;
                    memory.hit(estimateInput(body.messages).tokens);
                }
                batch.overview = previous?.overview ?? (await send());
                return batch.overview;
            }
            const prior = batch.saved?.repairs[key];
            const reply = prior ?? (await send());
            // Retain just the model receipt; no host metadata or usage counters.
            const choice = reply?.choices?.[0];
            if (choice?.finish_reason === 'stop' && !choice.message?.refusal)
                batch.repairs[key] = {
                    choices: [{ finish_reason: 'stop', message: { content: choice.message.content } }],
                };
            return reply;
        },
        commit(batch) {
            if (!batch?.key || !batch.targets.every((t) => done.has(t.id))) return;
            memory.cache.write(batch.key, { overview: batch.overview, repairs: batch.repairs });
        },
    };
}
