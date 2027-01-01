import { decisions, reconcileReview } from '../domain/relations.js';

function counterEvidence(items, graph) {
    return items.map(({ refs, reason }) => {
        if (
            !Array.isArray(refs) ||
            !refs.length ||
            refs.length > 32 ||
            refs.some((i) => !Number.isInteger(i) || !graph.facts[i]) ||
            typeof reason !== 'string' ||
            !reason.trim()
        )
            throw Error('反证引用无效');
        return { refs, reason: reason.slice(0, 200) };
    });
}
function payload({ evidence, people, context }) {
    return { evidence, people, context };
}

// Independent arguments share only validated facts. A final verdict is never checkpointed.
export function deliberation(ask, rules) {
    return [
        {
            id: 'support',
            deps: ['merge'],
            run: ([graph], signal) =>
                ask('support', payload(graph), signal, (items) => {
                    const hits = decisions(items, graph, rules);
                    return { hits, proposals: items.map(({ rule, refs, state }) => ({ rule, refs, state })) };
                }),
        },
        {
            id: 'counter',
            deps: ['merge'],
            run: ([graph], signal) =>
                ask('counter', payload(graph), signal, (items) => counterEvidence(items, graph)),
        },
        {
            id: 'judge',
            deps: ['merge', 'support', 'counter'],
            async run([graph, pro, counters], signal) {
                const items = await ask(
                    'verdict',
                    { ...payload(graph), support: pro.proposals, counters },
                    signal,
                );
                return reconcileReview(pro.hits, decisions(items, graph, rules));
            },
        },
    ];
}
