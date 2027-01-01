import { el, row, button } from './dom.js';
import { levels } from '../domain/profiles.js';

// Never insert source names, variable names, entry keys, raw paths or text in filtered mode.
export function location(report) {
    const sources = report.sources;
    const names = { card: '卡', embedded: '内嵌书', external: '外部书' };
    return (f) => {
        const source = sources.findIndex((s) => s.kind === f.kind && s.id === f.id) + 1;
        const uid = /^\d{1,12}$/.test(f.uid) ? ' UID ' + f.uid : '';
        const field = f.path
            .split('/')
            .map((k) =>
                /^(?:\d{1,12}|data|extensions|RubyAnalyzer|presets|tasks|content|promptKey|replaceString|findRegex|regex_scripts|tavern_helper|scripts|description|first_mes|alternate_greetings|personality|scenario|character_book|entries|comment|keys?|jailbreak|items|referencePool|depth_prompt|prompt|cardScripts|stat_data|MVU|mvu)$/.test(
                    k,
                )
                    ? k
                    : '…',
            )
            .slice(1)
            .join('/');
        const where = uid ? uid + ' / ' + field.split('/').at(-1) : ' / ' + field;
        return names[f.kind] + source + where + (f.disabled ? '〔禁用〕' : '');
    };
}

function section(title, items, describe) {
    const details = el('details');
    const summary = el('summary', title + ' · ' + items.length);
    details.append(summary);
    details.ontoggle = () => {
        details.replaceChildren(summary);
        if (!details.open) return;
        let pos = 0;
        function next() {
            more.remove();
            for (const item of items.slice(pos, pos + 20)) {
                const line = el('section');
                for (const text of describe(item, pos++)) if (text) line.append(el('div', text));
                details.append(line);
            }
            if (pos < items.length) details.append(more);
        }
        const more = button('再看 20 条', next);
        next();
    };
    return details;
}
const flags = {
    script: '脚本标记',
    external: '外部地址',
    network: '网络调用',
    command: '命令桥接',
    write: '写入接口',
    render: 'HTML 渲染',
};
const rules = (items) => items.map((r) => r.label).join('、');
const pos = (hit) => ' [' + hit.start + ', ' + hit.end + ')';

export function showDeep(root, report, back, caption = '返回选材') {
    const { ruby, variables, scripts, keywords, chains } = report.deep;
    const at = location(report);
    const active = ruby.tasks.filter((t) => t.enabled);
    const hidden = active.filter((t) => t.prompts.some((p) => p.disabled));
    root.replaceChildren(
        row(el('h3', '深度审查 · 已过滤原文'), button(caption, back)),
        el(
            'p',
            report.entries +
                ' 条书目 · ' +
                report.fragments +
                ' 个字段 · ' +
                report.hits.length +
                ' 处字面线索',
        ),
        el(
            'small',
            '按已选偏好扫描。以下是配置引用和字面线索，否定与条件句也可能命中。禁用条目可能被插件直接读取，不能据此断言情节发生。',
        ),
        el('p', 'RUBY 启用任务 ' + active.length + ' 个，其中 ' + hidden.length + ' 个引用禁用提示。'),
    );
    if (report.index) {
        const advisory = [...new Set([...report.degraded, ...report.notes])];
        if (advisory.length) root.append(el('small', advisory.join(' · ')));
    }
    if (report.gaps.length) root.append(el('p', [...new Set(report.gaps)].join(' · '), 'ci-warning'));
    const ranked = [...ruby.tasks].sort((a, b) => Number(b.priority) - Number(a.priority));
    root.append(
        section('RUBY · 输入 → 任务 → 输出', ranked, (t) => [
            t.priority ? '优先复核 · 提示含绝对雷点字面线索' : '',
            '预设 ' +
                (t.preset + 1) +
                ' / ' +
                (t.startup ? '启动任务' : '任务 ' + (t.index + 1)) +
                ' · ' +
                (!t.enabled ? '未启用或状态未知' : t.manual ? '手动' : t.director ? '导演调度' : '周期调度'),
            [
                t.gated ? '有关键词门槛' : '',
                t.slots.length ? '配置位置 ' + t.slots.join('、') : '',
                t.override ? '附加指令已配置' : '',
            ]
                .filter(Boolean)
                .join(' · '),
            '参考候选 ' +
                (t.inputs.map(at).join('、') || '无') +
                ' → 提示 ' +
                (t.prompts.map(at).join('、') || '未定位') +
                ' → ' +
                (t.output ? '输出键已配置' : '输出未知'),
            t.output
                ? t.outputDisabled
                    ? '输出配置为禁用'
                    : t.outputConstant
                      ? '输出配置为常驻'
                      : '输出非常驻'
                : '',
            t.previous.length
                ? '读取先前输出 ' +
                  t.previous.map((i) => (i === t.index ? '本任务' : '任务 ' + (i + 1))).join('、')
                : '',
            t.direct.length ? '提示内线索 ' + rules(t.direct) : '',
            t.rules.length ? '含参考的线索 ' + rules(t.rules) : '',
        ]),
    );
    const groups = new Map();
    for (const hit of report.hits) {
        if (!groups.has(hit.rule)) groups.set(hit.rule, []);
        groups.get(hit.rule).push(hit);
    }
    for (const [rule, hits] of groups) {
        root.append(
            section(levels[rule.severity] + ' / ' + rule.label, hits, (h) => [
                at(h.fragment) + pos(h),
                h.markers.join(' · '),
                h.fragment.uid != null
                    ? [
                          h.fragment.constant ? '常驻标记' : '触发待核',
                          Number.isFinite(h.fragment.probability)
                              ? '配置概率 ' + h.fragment.probability + '%'
                              : '',
                      ]
                          .filter(Boolean)
                          .join(' · ')
                    : '',
            ]),
        );
    }
    root.append(
        section('跨条目候选链 · 未验证可达性', chains, (c) => [
            at(c.source) + ' → ' + c.first + ' → ' + at(c.middle) + ' → ' + c.last + ' → ' + at(c.target),
            rules(c.rules),
        ]),
        section('变量读写与条件', variables, (v, i) => [
            '变量 ' + (i + 1) + ' · ' + rules(v.rules),
            '写入 ' + (v.writes.map((m) => at(m.fragment) + pos(m)).join('、') || '未找到'),
            '读取 ' +
                (v.reads
                    .map((m) => at(m.fragment) + pos(m) + (m.condition ? '〔条件附近〕' : ''))
                    .join('、') || '未找到'),
        ]),
        section('正则与脚本迹象', scripts, (s) => [
            at(s.fragment),
            s.flags.map((f) => flags[f.code] + pos(f)).join(' · '),
        ]),
        section('世界书字面关键词关联 · 仅候选', keywords, (k) => [
            at(k.source) + pos(k) + ' → ' + at(k.target),
        ]),
    );
}
