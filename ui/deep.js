import { tr } from './locale.js';
import { reportCopy } from './report-copy.js';
import { el, row, button } from './dom.js';
import { levels } from '../domain/profiles.js';

// Never insert source names, variable names, entry keys, raw paths or text in filtered mode.
export function location(report, t = tr) {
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
        return t(names[f.kind]) + source + where + (f.disabled ? t('〔禁用〕') : '');
    };
}

function makeSection(moreLabel, title, items, describe) {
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
        const more = button(moreLabel, next);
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
const pos = (hit) => ' [' + hit.start + ', ' + hit.end + ')';

export function showDeep(root, report, back, caption, locale) {
    const copy = reportCopy(locale),
        translate = copy.t;
    const section = (...args) => makeSection(translate('再看 20 条'), ...args);
    const rules = (items) => items.map(copy.label).join(translate('、'));
    const { ruby, variables, scripts, keywords, chains } = report.deep;
    const at = location(report, translate);
    const active = ruby.tasks.filter((t) => t.enabled);
    const hidden = active.filter((t) => t.prompts.some((p) => p.disabled));
    root.replaceChildren(
        row(el('h3', translate('深度审查 · 已过滤原文')), button(caption ?? translate('返回选材'), back)),
        el(
            'p',
            report.entries +
                translate(' 条书目 · ') +
                report.fragments +
                translate(' 个字段 · ') +
                report.hits.length +
                translate(' 处字面线索'),
        ),
        el(
            'small',
            translate(
                '按已选偏好扫描。以下是配置引用和字面线索，否定与条件句也可能命中。禁用条目可能被插件直接读取，不能据此断言情节发生。',
            ),
        ),
        el(
            'p',
            translate('RUBY 启用任务 ') +
                active.length +
                translate(' 个，其中 ') +
                hidden.length +
                translate(' 个引用禁用提示。'),
        ),
    );
    if (report.index) {
        const advisory = [...new Set([...report.degraded, ...report.notes])];
        if (advisory.length) root.append(el('small', advisory.map(copy.notice).join(' · ')));
    }
    if (report.gaps.length)
        root.append(el('p', [...new Set(report.gaps)].map(copy.notice).join(' · '), 'ci-warning'));
    const ranked = [...ruby.tasks].sort((a, b) => Number(b.priority) - Number(a.priority));
    root.append(
        section(translate('RUBY · 输入 → 任务 → 输出'), ranked, (t) => [
            t.priority ? translate('优先复核 · 提示含绝对雷点字面线索') : '',
            translate('预设 ') +
                (t.preset + 1) +
                ' / ' +
                (t.startup ? translate('启动任务') : translate('任务 ') + (t.index + 1)) +
                ' · ' +
                (!t.enabled
                    ? translate('未启用或状态未知')
                    : t.manual
                      ? translate('手动')
                      : t.director
                        ? translate('导演调度')
                        : translate('周期调度')),
            [
                t.gated ? translate('有关键词门槛') : '',
                t.slots.length ? translate('配置位置 ') + t.slots.join(translate('、')) : '',
                t.override ? translate('附加指令已配置') : '',
            ]
                .filter(Boolean)
                .join(' · '),
            translate('参考候选 ') +
                (t.inputs.map(at).join(translate('、')) || translate('无')) +
                translate(' → 提示 ') +
                (t.prompts.map(at).join(translate('、')) || translate('未定位')) +
                ' → ' +
                (t.output ? translate('输出键已配置') : translate('输出未知')),
            t.output
                ? t.outputDisabled
                    ? translate('输出配置为禁用')
                    : t.outputConstant
                      ? translate('输出配置为常驻')
                      : translate('输出非常驻')
                : '',
            t.previous.length
                ? translate('读取先前输出 ') +
                  t.previous
                      .map((i) => (i === t.index ? translate('本任务') : translate('任务 ') + (i + 1)))
                      .join(translate('、'))
                : '',
            t.direct.length ? translate('提示内线索 ') + rules(t.direct) : '',
            t.rules.length ? translate('含参考的线索 ') + rules(t.rules) : '',
        ]),
    );
    const groups = new Map();
    for (const hit of report.hits) {
        if (!groups.has(hit.rule)) groups.set(hit.rule, []);
        groups.get(hit.rule).push(hit);
    }
    for (const [rule, hits] of groups) {
        root.append(
            section(translate(levels[rule.severity]) + ' / ' + copy.label(rule), hits, (h) => [
                at(h.fragment) + pos(h),
                h.markers.map((v) => translate(v)).join(' · '),
                h.fragment.uid != null
                    ? [
                          h.fragment.constant ? translate('常驻标记') : translate('触发待核'),
                          Number.isFinite(h.fragment.probability)
                              ? translate('配置概率 ') + h.fragment.probability + '%'
                              : '',
                      ]
                          .filter(Boolean)
                          .join(' · ')
                    : '',
            ]),
        );
    }
    root.append(
        section(translate('跨条目候选链 · 未验证可达性'), chains, (c) => [
            at(c.source) + ' → ' + c.first + ' → ' + at(c.middle) + ' → ' + c.last + ' → ' + at(c.target),
            rules(c.rules),
        ]),
        section(translate('变量读写与条件'), variables, (v, i) => [
            translate('变量 ') + (i + 1) + ' · ' + rules(v.rules),
            translate('写入 ') +
                (v.writes.map((m) => at(m.fragment) + pos(m)).join(translate('、')) || translate('未找到')),
            translate('读取 ') +
                (v.reads
                    .map((m) => at(m.fragment) + pos(m) + (m.condition ? translate('〔条件附近〕') : ''))
                    .join(translate('、')) || translate('未找到')),
        ]),
        section(translate('正则与脚本迹象'), scripts, (s) => [
            at(s.fragment),
            s.flags.map((f) => translate(flags[f.code]) + pos(f)).join(' · '),
        ]),
        section(translate('世界书字面关键词关联 · 仅候选'), keywords, (k) => [
            at(k.source) + pos(k) + ' → ' + at(k.target),
        ]),
    );
}
