// A rule may have several alternatives. Keep each clause intact when composing presets.
const narrativeLevels = ['背景提及', '剧情涉及', '直接描写'];
export const axes = {
    avoid: { title: '可规避性', values: ['可避开', '不可避开'] },
    trigger: {
        title: '触发条件',
        values: ['既有设定', '必经剧情', '玩家选择', '条件事件', '随机事件', '后台任务'],
    },
    depiction: { title: '描写程度', values: [...narrativeLevels, '核心玩法', '后台生成'] },
    target: { title: '影响对象', values: ['玩家', '主要角色', '配角'] },
};
const unknown = '不确定';
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function normalize(key, values) {
    return axes[key].values.filter((v) => values.includes(v));
}

export function alternatives(rows) {
    const unique = new Map();
    for (const row of rows) {
        if (!record(row) || Object.keys(row).some((k) => !Object.hasOwn(axes, k)))
            throw Error('未知判定维度');
        const clause = {};
        for (const key of Object.keys(axes)) {
            if (!Object.hasOwn(row, key)) continue;
            const list = row[key];
            if (
                !Array.isArray(list) ||
                !list.length ||
                list.length > axes[key].values.length ||
                list.some((v) => !axes[key].values.includes(v))
            )
                throw Error('判定维度选项无效');
            clause[key] = normalize(key, list);
        }
        if (!Object.keys(clause).length) throw Error('空白条件请使用不限');
        unique.set(JSON.stringify(clause), clause);
    }
    return [...unique.keys()].sort().map((k) => unique.get(k));
}
export function readRanges(raw, known) {
    if (!record(raw)) throw Error('检查范围格式无效');
    return Object.fromEntries(
        Object.entries(raw).map(([id, rows]) => {
            if (!known.has(id) || !Array.isArray(rows) || !rows.length || rows.length > 100)
                throw Error('检查范围无效或过多');
            return [id, alternatives(rows)];
        }),
    );
}
export function mergeRanges(previous, rule) {
    if (!previous) return rule.ranges;
    if (!previous.ranges || !rule.ranges) return undefined;
    return alternatives([...previous.ranges, ...rule.ranges]);
}

const asksDepiction = (rules) => rules.some((r) => r.ranges?.some((row) => row.depiction));
const depictionGuide =
    'depiction按同一事件实际呈现选一项：仅设定或往事一笔带过为背景提及，事件在剧情发生但略去过程为剧情涉及，具体呈现过程或感官细节为直接描写。另可叠加核心玩法（围绕该事件反复互动）或后台生成（任务主动创作或推进该事件，记录和总结不算）。仅见生成指令不推断实际描写强度。';

export function impactExample(rules) {
    if (asksDepiction(rules))
        return ',"impact":{"avoid":["不确定"],"trigger":["条件事件"],"target":["配角"],"depiction":["剧情涉及"]}';
    return rules.some((r) => r.ranges)
        ? ',"impact":{"avoid":["不确定"],"trigger":["条件事件"],"target":["配角"]}'
        : '';
}

const routeGuidance =
    'avoid只选一项。固定同一对象与风险，跨路线核对最终结果。玩家可主动选择一条明确安全的路径就填可避开，即使另一线内必然发生。所有可达路线都发生或分支最终汇合仍发生填不可避开，换时间或原因不算避开。仅随机幸存、其他结局不明或只有触发条件填不确定。不要把配角结局算给玩家。摘要与avoid须一致，只用上述原词。';

export function rangeGuidance(rules) {
    if (!rules.some((r) => r.ranges)) return '';
    return (
        '仅对带ranges的标签，先按标签本义查证。明确写出触发条件及结果的事件即使尚未发生也算optional，不得当作无命中。对同一事件判断所列维度，优先返回符合范围的事件，其次不确定的，只有范围外事件也要返回供本地筛选，不得据此报clear。影响对象按标签涉及的人判，角色死亡也检查配角。不同条件组任选一组，组内维度同时满足，维度内任选。不要拼接不同事件。普通书目中的故事事实按正文判断，不能把世界书启用当作后台任务。' +
        '命中对象附impact字段，命中数组则在摘要后第六格附同样对象。各字段用数组，按证据填写，不照抄示例，缺证填["不确定"]。范围不同也要填写，禁止只在摘要中说明。' +
        Object.entries(axes)
            .filter(([key]) => key !== 'depiction' || asksDepiction(rules))
            .map(([key, x]) => key + '（' + x.title + '）限' + x.values.join('、'))
            .join('。') +
        '。' +
        (asksDepiction(rules) ? depictionGuide : '') +
        (rules.some((r) => r.ranges?.some((row) => row.avoid))
            ? routeGuidance
            : 'avoid只选一项。没有明确路径不能推断可避开。') +
        'trigger可多选，指剧情发生机制而非书目关键词。target只列直接受影响者或该属性所属者，可多选，玩家单列，主要角色指其他核心人物，目击者不算。背叛看被背叛者，死亡看死者。摘要简述依据。'
    );
}

// Accept exact model synonyms only. Stored profile values still use the canonical vocabulary.
const avoidAliases = new Map([
    ['可规避', '可避开'],
    ['可避免', '可避开'],
    ['不可规避', '不可避开'],
    ['无法规避', '不可避开'],
    ['不可避免', '不可避开'],
    ['无法避免', '不可避开'],
]);

function impactValues(key, raw) {
    const values = typeof raw === 'string' ? [raw] : raw;
    if (key !== 'avoid' || !Array.isArray(values) || values.length !== 1) return values;
    const value = values[0];
    if (typeof value !== 'string') return values;
    const label = value.trim();
    return [avoidAliases.get(label) ?? label];
}

// Never coerce missing, conflicting or out-of-vocabulary model values into a definite exclusion.
export function readImpact(raw) {
    const result = {};
    for (const key of Object.keys(axes)) {
        if (key === 'depiction' && raw?.[key] == null) continue;
        const values = impactValues(key, raw?.[key]);
        const valid =
            Array.isArray(values) &&
            values.length &&
            values.length <= axes[key].values.length &&
            (key !== 'avoid' || values.length === 1) &&
            (key !== 'depiction' || values.filter((v) => narrativeLevels.includes(v)).length <= 1) &&
            values.every((v) => axes[key].values.includes(v));
        result[key] = valid ? normalize(key, values) : [unknown];
    }
    return result;
}
export function matchRange(ranges, impact) {
    let uncertain = false;
    for (const row of ranges) {
        let missing = false,
            mismatch = false;
        for (const [k, allowed] of Object.entries(row)) {
            const actual = impact[k] ?? [unknown];
            if (actual.some((v) => allowed.includes(v))) continue;
            // A task can mandate generation without specifying how detailed the text will be.
            const unspecifiedLevel =
                k === 'depiction' &&
                allowed.some((v) => narrativeLevels.includes(v)) &&
                !actual.some((v) => narrativeLevels.includes(v));
            if (actual.includes(unknown) || unspecifiedLevel) missing = true;
            else mismatch = true;
        }
        if (mismatch) continue;
        if (!missing) return 'match';
        uncertain = true;
    }
    return uncertain ? 'unknown' : 'outside';
}
export function describeImpact(impact) {
    return Object.values(impact)
        .map((values) => values.join('、'))
        .join(' · ');
}
