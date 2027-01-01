import { ruleLabel, groupName } from './tag-display.js';
import { locationOf } from '../domain/detect.js';
import { summary, judgement, heading } from './semantic.js';
import { levels } from '../domain/profiles.js';
import { el, button, row } from './dom.js';

function evidence(hit) {
    const { fragment, start, end, rule } = hit;
    const box = el('section');
    if (hit.state) box.append(judgement(hit));
    const location = locationOf(hit);
    const copy = button('复制定位', async () => {
        try {
            await navigator.clipboard.writeText(location);
            copy.textContent = '已复制';
        } catch {
            copy.textContent = '请手动复制上方定位';
        }
    });
    const preview = el('pre');
    const { text } = fragment;
    preview.append(
        text.slice(Math.max(0, start - 90), start),
        el('mark', text.slice(start, end)),
        text.slice(end, end + 90),
    );
    box.append(
        el('small', location),
        preview,
        row(
            copy,
            button('查看完整字段', () => {
                preview.replaceChildren(
                    text.slice(0, start),
                    el('mark', text.slice(start, end)),
                    text.slice(end),
                );
                preview.querySelector('mark').scrollIntoView({ block: 'center' });
            }),
        ),
    );
    if (rule.definition || rule.exclusions || rule.subject || rule.time) {
        box.append(
            el(
                'p',
                [rule.definition, rule.exclusions && '例外 ' + rule.exclusions, rule.subject, rule.time]
                    .filter(Boolean)
                    .join(' · '),
            ),
        );
    }
    return box;
}

function disclosure(title, build) {
    const node = el('details');
    const summary = el('summary', title);
    node.append(summary);
    node.ontoggle = () => {
        node.replaceChildren(summary);
        if (node.open) node.append(build());
    };
    return node;
}

export function showReport(root, report, back) {
    const { hits, sources, fragments, entries, gaps } = report;
    root.replaceChildren(
        row(
            el('h3', gaps.length ? '审查有缺口' : report.semantic ? '语义复核结束' : '本地扫描结束'),
            button('返回选材', back),
        ),
        report.semantic
            ? summary(report)
            : el('p', fragments + ' 个字段 · ' + entries + ' 条书目记录 · ' + hits.length + ' 处待核线索'),
        el(
            'small',
            report.semantic
                ? '仅校验引文和结构，模型判断可能出错。次数为证据位置数，未证明分支实际可达。未命中不代表安全。'
                : '只匹配字面词，含否定、往事和禁用条目。次数不等于事件数。未命中也不能证明安全。未分析动态脚本或实际触发条件。',
        ),
    );
    if (gaps.length) root.append(el('p', [...new Set(gaps)].join(' · '), 'ci-warning'));
    root.append(
        disclosure('查看来源与覆盖范围', () => {
            const list = el('div');
            for (const s of sources)
                list.append(el('p', [s.kind, s.id, s.count + ' 个字段', ...s.gaps].join(' · ')));
            return list;
        }),
    );
    const groups = new Map();
    for (const h of hits) {
        const key = h.rule.id + '/' + h.state;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(h);
    }
    for (const items of groups.values()) {
        const rule = items[0].rule;
        root.append(
            disclosure(
                [
                    heading(items[0]),
                    levels[rule.severity],
                    groupName(rule.category),
                    ruleLabel(rule),
                    items.length + ' 处',
                ]
                    .filter(Boolean)
                    .join('  /  '),
                () => {
                    const box = el('div');
                    let offset = 0;
                    function more() {
                        next.remove();
                        for (const hit of items.slice(offset, offset + 15)) box.append(evidence(hit));
                        offset += 15;
                        if (offset < items.length) box.append(next);
                    }
                    const next = button('再看 15 处', more);
                    more();
                    return box;
                },
            ),
        );
    }
}
