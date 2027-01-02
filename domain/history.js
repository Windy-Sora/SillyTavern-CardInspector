// Button IDs are stable across renames. Keep profile rules editable in the
// ordinary manager; bulk selection must never revive hidden presets.
export const addedHistoryPresets = [
    ['prior-love', '非初恋', ['T346']],
    ['ex-present', '前任还在场', ['T067']],
    ['lingering', '旧情未了', ['T068']],
    ['win-back', '追爱火葬场', ['T094']],
];
export const historyButtons = [
    'past',
    'history',
    'prior-love',
    'intimacy',
    'ex-present',
    'lingering',
    'substitute',
    'win-back',
];
export function historySelection(state, enable) {
    const ids = new Set(state.selected);
    for (const { id, visible } of state.items) {
        if (!visible || !historyButtons.includes(id)) continue;
        if (enable) ids.add(id);
        else ids.delete(id);
    }
    return { ...state, selected: [...ids] };
}

const historyIds = new Set([
    'past',
    'briefHistory',
    'unresolved',
    'T094',
    'T346',
    ...Array.from({ length: 18 }, (_, i) => 'T0' + (62 + i)),
]);
export const isHistoryRule = (rule) => historyIds.has(rule.id);
const clues =
    /前任|前男友|前女友|前夫|前妻|初恋|曾经?喜欢|暗恋|交往过|谈过|旧爱|旧情|分手|难忘|挽回|追夫|追妻|替身|替代品|备胎|恋爱史|亲密经历|ex[- ]?(?:wife|husband|partner|girlfriend|boyfriend)|first love|used to date|\b(?:dated|exes|crush|unrequited|broke up|former partner)\b|still loves|win .{1,12} back/i;
export const historyClue = (text) => clues.test(text);
export function historyGuidance(rules) {
    if (!rules.some(isHistoryRule)) return '';
    return '感情经历逐人核对：谁在何时对谁有何感情或行为。分开判断心动、已结束的正式恋情、身体亲密和当前状态，不能相互推定。不能把不同人的经历合并计数，反复与同一人分合不算多个对象。过往经历即使已经放下、仅出现于回忆也算。注意英文的主客体：dated then broke up 指已结束的恋爱；had a crush on 是主动喜欢，不能算正式交往；被喜欢不算自己动心。仅检查所选标签，摘要说明当事人和时间依据。';
}

export function historyReceipt(rules) {
    if (!rules.some((r) => r.id === 'T346')) return '';
    return 'T346须引用角色曾对他人动心的直接依据，如单恋、爱慕、爱上过。仅有交往年数、正式恋爱、分手、前任数量只能证明关系履历，不能证明动心，即使多段长期交往也将T346放入clear。';
}
