import { reachability } from './context.js';
// Ranking signals only. A negation can be a lie, and an author's note can
// contain story facts. Never erase the field or infer a verdict from a match.
const boundary =
    /分手|离婚|离异|复合|复婚|结束(?:了)?(?:恋情|关系|婚姻)|分居|恋爱前|婚前|婚后|交往前|确立关系|前任|前男友|前女友|同名|撤回|撤销|到期|重新(?:同意|授权)|事后|break[- ]?up|broke up|divorc|remarri|rekindl|separat(?:ion|ed)|before (?:dating|marriage)|ex-partner|renewed consent/i;
const correction =
    /澄清|误会|误传|不实|同名|造谣|辟谣|当事人否认|撒谎|谎称|实则|其实|真相|事实是|更正|false rumou?r|lied about|mistaken identity|in fact/i;
const contrast =
    /但是|然而|可是|实际上|但|却|并非|不是没有|并不是|不代表|不等于|不过|后来|曾经|此前|偷偷|瞒着|暗中|仍然|\b(?:but|however|actually|except)\b/i;
const mention =
    /禁止|严禁|不准|不得|杜绝|二创|转载|作者声明|创作须知|从未|没有出轨|不会出轨|绝不背叛|无牛|拒绝了|禁止改编|no (?:ntr|cheating)|fan ?works?|never cheated/i;
export const timelineSignal = (text) => boundary.test(text) || correction.test(text);
export function relationshipWeight(text) {
    if (timelineSignal(text)) return 12;
    if (mention.test(text) && !contrast.test(text)) return -12;
    return 0;
}

// Built-in relationship tags span T037–T060. T061 covers friendship.
const relationshipRules = new Set([
    'breach',
    'third',
    'secrecy',
    'parallel',
    'multiple',
    'past',
    'briefHistory',
    'T063',
    'T064',
    'T067',
    'T068',
    'T071',
    'T072',
    ...Array.from({ length: 24 }, (_, i) => 'T0' + (37 + i)),
]);
export const concernsRelationships = (rules) => rules.some((rule) => relationshipRules.has(rule.id));

// Include clarifications and relationship transitions even if the triggering
// event is in a different book. Caller enforces the original request budget.
export function timelineRefs(packet) {
    const refs = [];
    for (const [id, { span, source }] of packet.spans) {
        if (source.kind !== 'card' && source.field !== 'content') continue;
        if (source.disabled && reachability(source) === 'inactive') continue;
        if (timelineSignal(span.fragment.text.slice(span.start, span.end))) refs.push(id);
    }
    return refs;
}

// A second pass must explicitly refute the original event, with a verified
// anchor and a second contextual cue. Silence or a missing receipt never clears it.
export function refutesPending(receipt, packet, hit) {
    const d = receipt.dismissal;
    if (
        !d ||
        hit.state !== 'pending' ||
        d.rule !== hit.rule.id ||
        receipt.issues.length ||
        receipt.found.length ||
        receipt.checked.size !== packet.items.length ||
        !Array.isArray(d.refs) ||
        d.refs.length < 1 ||
        d.refs.length > 6
    )
        return false;
    const evidence = d.refs.map((n) => packet.spans.get(n));
    if (
        evidence.some(
            (x) =>
                !x ||
                (x.source.disabled && reachability(x.source) !== 'scheduled') ||
                (x.source.kind === 'card' ? x.source.field === 'name' : x.source.field !== 'content'),
        )
    )
        return false;
    const first = evidence[0].span;
    if (first.ref !== hit.ref || first.start !== hit.start) return false;
    const routes = new Set(
        evidence
            .map((x) => x.span.fragment.path)
            .filter((path) => /^\/data\/(first_mes|alternate_greetings\/|group_only_greetings\/)/.test(path)),
    );
    if (routes.size > 1) return false;
    return evidence.some(({ span }) => {
        const text = span.fragment.text.slice(span.start, span.end);
        return d.reason === 'timeline'
            ? boundary.test(text)
            : d.reason === 'clarified'
              ? correction.test(text)
              : d.reason === 'negated' && span === first && mention.test(text) && !contrast.test(text);
    });
}
