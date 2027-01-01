import { matchRange, readImpact } from './dimensions.js';
import { verdictFor } from './assessment.js';

// History is scoped when compiling the rule, before quick scans can stop on a match.
export const allowances = {
    harem: '玩家中心的后宫',
    allFemale: '允许全女世界背景',
    playerHistory: '仅涉及玩家本人',
    friendship: '女角色间的非恋爱亲近',
    independent: '无承诺冲突的女性间独立恋爱',
    open: '已获明确同意的开放关系',
};
// Retain the legacy key for saved profiles and report labels. T063 now always excludes the player.
export const selectableAllowances = Object.fromEntries(
    Object.entries(allowances).filter(([key]) => key !== 'playerHistory'),
);
export function enabled(policy) {
    return Object.keys(selectableAllowances).some((k) => policy?.[k] === true);
}
export function readPolicy(raw) {
    if (raw != null && (typeof raw !== 'object' || Array.isArray(raw))) throw Error('豁免设置格式无效');
    return Object.fromEntries(
        Object.keys(allowances).map((k) => {
            if (raw?.[k] != null && typeof raw[k] !== 'boolean') throw Error('豁免开关无效');
            return [k, raw?.[k] === true];
        }),
    );
}

// Conservative fallback for a model that still reports an explicit player-only sentence.
// Never suppress mixed passages, ambiguous partners, or another tag on the same evidence.
const playerOnly =
    /^(?:她|他|角色|女主|男主|\{\{char\}\})?(?:过去|此前|曾经|曾|一直)?(?:仅|只|仅仅)?(?:和|与|跟)(?:\{\{user\}\}|玩家(?:本人)?)(?:曾经|曾)?(?:有过|发生过|有)(?:亲密经历|亲密关系|性关系)[。.!！]?$/i;

const relationshipStructures = new Set(['multiple', 'parallel', 'T023', 'T024', 'T025', 'T034']);
function exception(hit, policy) {
    if (hit.state !== 'confirmed' || hit.fragment?.disabled || !hit.support?.length) return;
    const text = hit.fragment.text.slice(hit.start, hit.end);
    if (
        hit.rule.id === 'T063' &&
        hit.support.length === 1 &&
        hit.start === 0 &&
        hit.end === hit.fragment.text.length &&
        playerOnly.test(text.replace(/\s+/g, ''))
    )
        return 'playerHistory';
    if (!relationshipStructures.has(hit.rule.id) && !['T033', 'femaleWorld'].includes(hit.rule.id)) return;
    const context = hit.support.map((s) => s.fragment.text.slice(s.start, s.end)).join('\n');
    const conflict =
        /没有同意|未同意|不同意|不接受|不认可|不知情|并非|并不|没有征得|撤回|未获|私下交往|瞒着|拒绝|撤销|被迫|背着|未经|欺骗|背叛|出轨|强迫|秘密交往/.test(
            context,
        );
    if (!conflict && hit.rule.id !== 'femaleWorld') {
        if (
            ['multiple', 'parallel'].includes(hit.rule.id) &&
            policy?.friendship === true &&
            /她们|两位女性|两名女性/.test(text) &&
            /只是朋友|纯友谊|只是闺蜜/.test(text)
        )
            return 'friendship';
        if (
            ['multiple', 'parallel'].includes(hit.rule.id) &&
            policy?.independent === true &&
            /她们|两位女性|两名女性/.test(text) &&
            /彼此相恋|成为恋人|相互恋爱/.test(text) &&
            /均为单身|双方单身|两人都单身/.test(text)
        )
            return 'independent';
        if (
            policy?.open === true &&
            /开放(?:式)?关系/.test(text) &&
            /(?:所有人|各方|双方|全员).{0,8}(?:明确同意|一致同意|自愿同意)/.test(text)
        )
            return 'open';
    }
    // A mention of the player is insufficient: the player must be the shared partner.
    // Consent can be in a second cited passage. Never infer a shared partner
    // from a secondary reference alone or combine unrelated characters' agreements.
    const sameField = hit.support.every((s) => s.fragment === hit.fragment);
    const consentText = sameField ? context : text;
    const centered =
        /(?:都|皆|同为|共同|全)[^。！？\n]{0,10}(?:\{\{user\}\}|玩家|男主)(?:的)?(?:女友|妻子|恋人|伴侣|爱人)|(?:\{\{user\}\}|玩家|男主)(?:同时)?(?:有|拥有|迎娶|与)(?:多|两|三|四|数)[^。！？\n]{0,8}(?:女友|妻子|恋人|伴侣|爱人)|(?:玩家|男主|\{\{user\}\})的后宫|(?:共同|一起|都)(?:只)?(?:与|和|跟)(?:\{\{user\}\}|玩家|男主)(?:相恋|恋爱|交往)/i.test(
            text,
        );
    const unanimous =
        /(?:都|一致|全员|共同|所有人|各方|彼此|全体成员|每个人|她们均)[^。！？\n]{0,8}(?:同意|认可|接受)/.test(
            consentText,
        );
    const setting =
        /全女(?:世界|社会|国度|背景)|除(?:了)?(?:\{\{user\}\}|玩家|男主)(?:以)?外(?:的)?(?:居民|成员|所有人|其余人)?(?:全是|都是|均为|皆为)(?:成年)?女性|(?:居民|人口|成员|人类|世界)[^。！？\n]{0,12}(?:全为|全是|皆为|均为|只有|都是)(?:成年)?女性/.test(
            text,
        );
    if (
        policy?.allFemale === true &&
        hit.rule.id === 'femaleWorld' &&
        setting &&
        !/并非全女|不是全女|并不都是女性|并非全为女性/.test(text) &&
        (!hit.scope || hit.scope === 'all_female')
    )
        return 'allFemale';
    if (
        policy?.harem === true &&
        relationshipStructures.has(hit.rule.id) &&
        centered &&
        unanimous &&
        !conflict &&
        (!hit.scope || hit.scope === 'player_group')
    )
        return 'harem';
}

// No mutable model context and no earlier findings removed from the input.
export function applyPolicy(result, policy) {
    const kept = [],
        exempt = [];
    for (const hit of result.findings) {
        const key = exception(hit, policy);
        if (key) exempt.push({ ...hit, exception: key });
        else if (hit.rule.ranges) {
            const impact = hit.impact ?? readImpact();
            const match = matchRange(hit.rule.ranges, impact);
            if (match === 'outside' && hit.state !== 'pending' && hit.support?.length)
                exempt.push({ ...hit, impact, exception: 'outside' });
            else if (match !== 'match') kept.push({ ...hit, impact, state: 'pending', rangeUnknown: true });
            else kept.push(hit);
        } else kept.push(hit);
    }
    return { ...result, ...verdictFor(kept, result.complete, result.limits), findings: kept, exempt };
}
