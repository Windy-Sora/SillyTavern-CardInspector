import { compose } from '../domain/compose.js';
import { activeRules } from '../domain/profiles.js';
import { axes } from '../domain/dimensions.js';
import { selectableAllowances } from '../domain/policy.js';
import { levels, explanations } from '../domain/rating.js';
import { tr } from './locale.js';
import { presetTitle } from './preset-title.js';
import { ruleGuide } from './tag-guide.js';

export function exceptionText(key) {
    return tr(
        {
            harem: '大家事先知情并同意和玩家交往时，不因多人关系本身报警。瞒着伴侣另找对象仍会查。',
            allFemale: '只接受全女世界这个背景。角色之间是否越界，仍按实际剧情判断。',
            friendship: '女性朋友之间的亲近不当作多线恋爱。明确写了恋爱关系时不适用。',
            independent: '两位女性彼此相恋，且没有违背对其他人的承诺时，不因这段关系本身报警。',
            open: '各方明确同意的开放关系，在约定范围内可以接受。事后才同意或已撤回同意的情况不算。',
        }[key],
    );
}
function rangeText(clause) {
    return Object.entries(clause)
        .map(([axis, values]) => tr(axes[axis].title) + ' · ' + values.map((v) => tr(v)).join(tr(' 或 ')))
        .join(tr('，同时满足 '));
}
// compose assigns a new ID to subsequent thresholds. Match their compiled definitions.
function historyScopes(selected) {
    const scopes = new Map();
    for (const { profile } of selected) {
        const rule = activeRules(profile).find((r) => r.id === 'briefHistory');
        if (rule) scopes.set(rule.definition, { label: rule.label, history: profile.history });
    }
    return scopes;
}
function historyScope({ subject, time, count, window }) {
    return [
        subject === '主角' ? tr('主角') : subject,
        time === '既往' ? tr('既往') : time,
        window,
        count ? tr('至少 {count} 位不同对象', { count }) : tr('需明确写出频繁更换对象'),
    ]
        .filter(Boolean)
        .join(' · ');
}
function member(rule, scopes) {
    const details = [];
    if (rule.ranges?.length) details.push({ title: tr('检查范围'), lines: rule.ranges.map(rangeText) });
    if (rule.exceptions?.length) details.push({ title: tr('自定义豁免'), lines: rule.exceptions });
    const match = scopes.get(rule.definition);
    const history =
        match &&
        match.label === rule.label &&
        (rule.id === 'briefHistory' || rule.id.startsWith('custom-combined-'));
    if (history) details.push({ title: tr('判断标准'), lines: [historyScope(match.history)] });
    return {
        ...ruleGuide(history ? { ...rule, id: 'briefHistory' } : rule),
        ruleId: rule.id,
        details,
        block: ['block', 'serious'].includes(rule.severity),
    };
}
function sample(list) {
    // Only summarize a whole family when all its checks carry this same severity.
    const remaining = new Set(list.map((m) => m.ruleId));
    const names = [];
    for (const [keys, name] of [
        [['T037', 'T038'], tr('NTR（包括玩家被绿）')],
        [['third', 'breach', 'T045', 'secrecy'], tr('出轨、脚踏多条船、隐瞒关系、第三者插足')],
        [['T051', 'T052', 'T053', 'T235'], tr('各类牛线（含可选和隐藏路线）')],
    ]) {
        if (!keys.every((k) => remaining.has(k))) continue;
        names.push(name);
        for (const k of keys) remaining.delete(k);
    }
    for (const m of list) if (remaining.has(m.ruleId)) names.push(m.name);
    return names.slice(0, 5).join(tr('、')) + (names.length > 5 ? tr('等 {n} 项', { n: list.length }) : '');
}
// Both a single preset and the combined view use the production composer.
// A preset is shown on its own, before any main-panel overrides.
export function filterGuide(state, item = null) {
    const source = item ? { items: [item], selected: [item.id] } : state;
    const { rules, policy, strictness } = compose(source);
    const selected = source.items.filter((i) => source.selected.includes(i.id));
    const scopes = historyScopes(selected);
    const members = rules.map((r) => member(r, scopes));
    const exceptions = Object.keys(selectableAllowances).filter((key) => policy[key] && members.length);
    const overrides = Object.entries(source.overrides ?? {}).filter(([k]) =>
        Object.hasOwn(selectableAllowances, k),
    );
    const block = members.filter((m) => m.block),
        warn = members.filter((m) => !m.block);
    const lines = [];
    if (!members.length) lines.push(tr('还没选中要检查的雷点。'));
    if (block.length) lines.push(tr('你想避开{list}。', { list: sample(block) }));
    if (warn.length) lines.push(tr('遇到{list}时只提醒你。', { list: sample(warn) }));
    if (exceptions.length)
        lines.push(
            tr('已启用「{list}」。出轨和第三者插足仍会检查。', {
                list: exceptions.map((k) => tr(selectableAllowances[k])).join(tr('、')),
            }),
        );
    if (rules.some((r) => r.ranges?.length || r.exceptions?.length))
        lines.push(tr('部分标签有范围限制或例外，见下方明细。'));
    const notes = [];
    if (members.length) {
        if (selected.length > 1)
            notes.push({
                title: tr('多选如何生效'),
                text: tr('任一雷点命中都会提示。重复标签取较高等级，严格度按最严格的方案执行。'),
            });
        notes.push({
            title: tr('判定严格度 · ') + tr(levels[strictness]),
            text: tr(explanations[strictness]),
        });
        for (const k of exceptions)
            notes.push({ title: tr(selectableAllowances[k]), text: exceptionText(k) });
        if (overrides.length)
            notes.push({
                title: tr('主界面手动调整'),
                text: overrides
                    .map(([k, v]) =>
                        tr(v ? '开启 {name}' : '关闭 {name}', { name: tr(selectableAllowances[k]) }),
                    )
                    .join(tr('、')),
            });
    }
    return {
        name: item ? presetTitle(item) : tr('我的筛选标准'),
        group: item ? tr('单独使用此方案时') : selected.map(presetTitle).join(tr('、')),
        description: item?.description,
        summary: lines.join(' '),
        members,
        notes,
    };
}
