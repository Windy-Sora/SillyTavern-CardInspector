import { describeImpact } from '../domain/dimensions.js';
import { insightView } from './insights.js';
import { helpButton } from './help.js';
import { levels } from '../domain/rating.js';
import { allowances } from '../domain/policy.js';
import { el, button, row } from './dom.js';
import { location } from './deep.js';
import { states, tagRows, explanationsFor, groupEvidence, headline, scopeNote } from './report-model.js';
const fields = {
    description: '角色描述',
    first_mes: '开场白',
    scenario: '场景',
    personality: '性格',
    system_prompt: '系统提示',
    mes_example: '对话示例',
    creator_notes: '作者备注',
    post_history_instructions: '历史后指令',
};
function feedback(result, key, title) {
    const marks = (result.localMarks ??= new Set());
    const control = button('', () => {
        if (marks.has(key)) marks.delete(key);
        else marks.add(key);
        refresh();
    });
    function refresh() {
        control.textContent = marks.has(key) ? '取消标记 · ' + title : '标记' + title;
        control.setAttribute('aria-pressed', String(marks.has(key)));
    }
    refresh();
    return control;
}
function appendExplanations(parent, group) {
    const notes = explanationsFor(group);
    if (!notes.length) return;
    const fold = el('details', '', 'ci-reasons');
    fold.append(el('summary', 'AI 判定说明' + (notes.length > 1 ? ' · ' + notes.length : '')));
    for (const { text, labels } of notes) {
        if (group.length > 1) fold.append(el('small', labels.join('、')));
        fold.append(el('p', text, 'ci-explanation'));
    }
    parent.append(fold);
}
function copyPosition(fragment, start, end) {
    const copy = button('复制位置', async () => {
        try {
            await navigator.clipboard.writeText(
                fragment.id + ' · ' + fragment.path + ' [' + start + ',' + end + ')',
            );
            copy.textContent = '已复制位置';
        } catch {
            copy.textContent = '请手动复制上方位置';
        }
    });
    return copy;
}

function evidence(group, at, tasks, result, copies) {
    const hit = group[0];
    const { fragment: f, start, end } = hit;
    const box = el('details');
    const standard = f.kind === 'card' && !f.format;
    const field = standard ? fields[f.path.slice(6)] : null;
    const greeting = standard && f.path.match(/^\/data\/alternate_greetings\/(\d+)$/);
    const places = [f, ...(copies?.get(f) ?? [])];
    const where =
        field ||
        (greeting
            ? '备选开场 ' + (Number(greeting[1]) + 1)
            : places
                  .map((place) =>
                      at(place)
                          .replace(/ \/ content$/, '')
                          .replace(/ \/ content〔禁用〕$/, '〔禁用〕'),
                  )
                  .join('、'));
    const linked = tasks.filter((t) => t.enabled && (t.prompts.includes(f) || t.inputs.includes(f)));
    const hint = linked.length ? ' · Ruby 后台引用' : '';
    const line = f.text.slice(0, start).split('\n').length;
    const card = el('article', '', 'ci-finding');
    for (const { state, labels } of tagRows(group)) {
        const line = el('div', '', 'ci-hit');
        line.append(el('small', states[state] ?? state));
        for (const label of labels) line.append(el('span', label, 'ci-risk-tag'));
        card.append(line);
    }
    card.append(el('small', where + ' · 第 ' + line + ' 行' + hint, 'ci-place'));
    const scopes = new Set(
        group
            .filter((h) => h.impact)
            .map(
                (h) =>
                    h.rule.label + ' · ' + describeImpact(h.impact) + (h.rangeUnknown ? ' · 范围待核' : ''),
            ),
    );
    for (const text of scopes) card.append(el('div', text, 'ci-impact'));
    appendExplanations(card, group);
    const summary = el('summary', f.format ? '定位与反馈' : '依据与原文位置');
    box.className = 'ci-evidence';
    box.append(summary);
    card.append(box);
    box.ontoggle = () => {
        box.replaceChildren(summary);
        if (!box.open) return;
        if (linked.length) box.append(el('p', '已启用的后台任务可能读取此处，详见「查看后台关联」。'));
        const related = new Set();
        const feedbackKeys = new Map();
        for (const item of group) {
            const prefix = group.length > 1 ? item.rule.label + ' · ' : '';
            if (!item.summary)
                box.append(
                    el('p', prefix + (f.format ? '扩展中的字面线索，仅做本地检查。' : '暂无判定摘要。')),
                );
            for (const extra of item.support?.slice(1) ?? []) {
                const lineNumber = extra.fragment.text.slice(0, extra.start).split('\n').length;
                for (const source of [extra.fragment, ...(copies?.get(extra.fragment) ?? [])])
                    related.add(at(source) + ' · 第 ' + lineNumber + ' 行');
            }
            feedbackKeys.set(item.rule.label, item);
        }
        for (const place of related) box.append(el('div', '关联依据 · ' + place));
        box.append(
            row(
                ...[...feedbackKeys].map(([label, item]) =>
                    feedback(result, item, feedbackKeys.size > 1 ? label + '误报' : '误报'),
                ),
            ),
        );
        if (f.format) return;
        for (const place of places)
            box.append(
                row(
                    el('small', place.id + ' · ' + place.path + ' · ' + start + '–' + end),
                    copyPosition(place, start, end),
                ),
            );
        const reveal = button('查看原文片段（可能剧透或含敏感内容）', () => {
            const text = el('pre');
            text.append(
                f.text.slice(Math.max(0, start - 60), start),
                el('mark', f.text.slice(start, end)),
                f.text.slice(end, end + 60),
            );
            reveal.replaceWith(text);
        });
        box.append(row(reveal));
    };
    return card;
}
function coverageDetails({ rows, initial, remaining, review }) {
    const panel = el('details');
    const kinds = { field: '角色字段', entry: '书目', task: 'Ruby 任务' };

    const status = {
        read: '已核对',
        record: '记录',
        conditional: '条件推进',
        generate: '主动生成',
        uncertain: '待核',
    };
    const counts = Object.entries(kinds).map(([kind, name]) => {
        const items = rows.filter((r) => r.kind === kind);
        return name + ' ' + items.filter((r) => r.type).length + '/' + items.length;
    });
    panel.append(
        el('summary', counts.join(' · ')),
        el(
            'p',
            '首轮通过 ' +
                initial +
                ' 项，补查通过 ' +
                (rows.length - initial - remaining.length) +
                ' 项。引用已核对不代表风险无遗漏。',
        ),
    );
    const display = (id) => {
        const entry = rows.find((r) => r.id === id);
        return entry?.uid ? id + ' (UID ' + entry.uid + ')' : id;
    };
    if (review)
        panel.append(
            el(
                'p',
                '定向复核通过 ' +
                    review.verified.length +
                    '/' +
                    review.selected.length +
                    ' 项，更新 ' +
                    review.changes.length +
                    ' 项。' +
                    (review.changes.length
                        ? '更新编号 ' + review.changes.map(display).join('、') + '。'
                        : '') +
                    (review.skipped ? '另有 ' + review.skipped + ' 项超出复核上限，仅保留初审。' : ''),
            ),
        );
    for (const diff of review?.disagreements ?? []) {
        panel.append(
            el(
                'small',
                diff.id +
                    ' 用途有分歧，初审为' +
                    status[diff.initial] +
                    '，复核为' +
                    status[diff.second] +
                    '。',
            ),
        );
    }
    for (const item of rows.filter((r) => r.kind === 'task' || !r.type)) {
        panel.append(
            el(
                'p',
                display(item.id) +
                    (item.prompts?.length ? ' → ' + item.prompts.map(display).join('、') : '') +
                    (item.manual ? ' · 手动' : item.gated ? ' · 有触发门槛' : '') +
                    ' · ' +
                    (status[item.type] ?? '未验证'),
            ),
        );
    }
    return panel;
}
function diagnostics(root, result, report, at, riskLabels) {
    const { limits, excluded } = result;
    const categories = result.categories?.filter((item) => !riskLabels || riskLabels.has(item.label));
    if (categories?.length) {
        const section = el('details');

        section.append(el('summary', '分类结果 · ' + categories.length + ' 项'));
        for (const item of categories)
            section.append(el('p', item.label + ' · ' + (states[item.state] ?? item.state)));
        root.append(section);
    }
    if (report.degraded?.length)
        root.append(el('p', '本地辅助分析 · ' + [...new Set(report.degraded)].join(' · ')));
    const notes = [...new Set([...limits, ...(report.notes ?? [])])];
    if (notes.length) root.append(el('p', notes.join(' · ')));
    root.append(el('small', '已选 ' + report.sources.length + ' 个来源 · 模型排除 ' + excluded + ' 处'));
    const receipt = result.decision?.receipt;
    if (receipt)
        root.append(el('p', '抽查回执 · 已确认 ' + receipt.received + ' / ' + receipt.expected + ' 项材料'));
    if (result.coverage) root.append(coverageDetails(result.coverage));
    if (result.usage) {
        const u = result.usage;
        if (result.expected) {
            const names = {
                extract: '摘录',
                blind: '盲读',
                support: '成立依据',
                counter: '反证',
                verdict: '裁决',
            };
            const coverage = Object.entries(result.expected)
                .filter(([, n]) => n)
                .map(([key, n]) => {
                    const stage = u.stages[key];
                    return (
                        names[key] +
                        ' ' +
                        (stage?.validated ?? 0) +
                        '/' +
                        n +
                        '（复用 ' +
                        (stage?.cached ?? 0) +
                        '）'
                    );
                });
            root.append(el('small', coverage.join(' · ')));
        }
        root.append(
            el(
                'p',
                u.calls +
                    ' 次请求 · ' +
                    (u.missing ? '用量不完整' : u.inputTokens + u.outputTokens + ' Token') +
                    (result.reasons?.length ? ' · 复核依据 ' + result.reasons.join('、') : ''),
            ),
        );
    }
    if (result.exempt?.length) {
        const section = el('details');
        section.append(el('summary', '已排除 ' + result.exempt.length + ' 处（范围或豁免）'));
        for (const h of result.exempt) {
            section.append(
                el(
                    'p',
                    h.rule.label +
                        ' · ' +
                        (h.exception === 'outside'
                            ? '范围外 · ' + describeImpact(h.impact)
                            : allowances[h.exception]) +
                        ' · ' +
                        at(h.fragment),
                ),
            );
            appendExplanations(section, [h]);
        }
        root.append(section);
    }
}

export function summary(
    root,
    result,
    report,
    { back, repair, deep, fullCheck, onlyLikes = false, riskLabels, strictness = 'standard' },
) {
    const at = location(report);
    const events = groupEvidence(result.findings, strictness, report.copies);
    const [title, tone] = headline(result, onlyLikes, strictness);
    const hero = el('div', '', 'ci-verdict ci-' + tone);
    const heading = el('h3', title);
    heading.tabIndex = -1;
    hero.append(row(heading, helpButton('report')));
    if (onlyLikes) hero.append(el('div', '本次只查喜好，未进行避雷判断。'));
    if (events.length) {
        const labels = new Set(result.findings.map((h) => h.rule.id));
        hero.append(el('div', labels.size + ' 个标签 · ' + events.length + ' 处证据'));
    }
    if (tone === 'clear' && events.length)
        hero.append(el('small', '宽松模式保留可选分支和待核线索，未计入评级。'));
    hero.append(el('small', (onlyLikes ? '' : levels[strictness] + ' · ') + scopeNote(result)));
    root.replaceChildren(hero);
    const outside = result.exempt?.filter((h) => h.exception === 'outside').length;
    if (outside) root.append(el('small', outside + ' 处不在所选范围内，可在「检查范围与用量」查看。'));
    if (result.insights) root.append(insightView(result.insights, at));
    if (result.errors.length) root.append(el('p', result.errors.join(' · '), 'ci-warning'));
    const list = el('div', '', 'ci-findings');
    let n = 0;
    const more = button('查看更多位置', next);
    function next() {
        more.remove();
        for (const group of events.slice(n, n + 10))
            list.append(evidence(group, at, report.deep.ruby.tasks, result, report.copies));
        n += 10;
        if (n < events.length) list.append(more);
    }
    next();
    root.append(list);
    root.append(row(button('返回选材', back), ...(fullCheck ? [button('进行全量检查', fullCheck)] : [])));
    const info = el('details', '', 'ci-report-info');
    const u = result.usage;
    const cost =
        u && !u.missing ? ' · ' + (u.inputTokens + u.outputTokens).toLocaleString('zh-CN') + ' Token' : '';
    info.append(el('summary', '检查范围与用量' + cost));
    diagnostics(info, result, report, at, riskLabels);
    appendExplanations(info, result.matches ?? []);
    const tools = el('details', '', 'ci-report-info');
    tools.append(
        el('summary', '后台关联与复查'),
        row(button('查看后台关联', deep), ...(onlyLikes ? [] : [button('修正工作台', repair)])),
        row(feedback(result, 'miss', '漏报'), el('small', '标记仅供本次复查，不上传。')),
    );
    root.append(info, tools);
    heading.focus({ preventScroll: true });
    const dialog = root.closest('.ci-main-scroll, dialog');
    if (dialog) dialog.scrollTop = 0;
}
export function consent(root, title, plan, signal) {
    return new Promise((resolve) => {
        const stop = () => resolve(false);
        signal.addEventListener('abort', stop, { once: true });
        const answer = (value) => {
            signal.removeEventListener('abort', stop);
            resolve(value);
        };
        root.replaceChildren(
            el('h3', '确认 AI 检查'),
            el('p', title),
            el(
                'p',
                '将经酒馆发送所选卡与世界书的标准文本（含禁用条目）、雷点规则及关联编号。不读取聊天，不发送额外提取的扩展脚本。',
            ),
            el(
                'p',
                plan.mode
                    ? '本次最多 ' +
                          plan.requests +
                          ' 次请求，累计输入上限 ' +
                          plan.chars +
                          ' 字符，输出上限 ' +
                          plan.output +
                          (plan.mode === 'avoid'
                              ? ' Token。首轮最多 ' +
                                plan.sampleChars +
                                ' 输入字符。遇到疑点或回执异常时最多补查一次，最多 ' +
                                plan.reviewChars +
                                ' 输入字符。不会自动升级到全量。'
                              : plan.mode === 'oneshot'
                                ? ' Token。一次发送所选角色文本、世界书和 Ruby 关联，脚本正文不发送。不拆分、不补查、不重试。大卡可能超出模型上下文或产生较高费用。'
                                : plan.probe
                                  ? ' Token。首轮最多 ' +
                                    plan.probe.output +
                                    ' Token。' +
                                    (plan.mode === 'avoid'
                                        ? '发现可靠绝对雷点可提前结束。'
                                        : '按标签分别检查。') +
                                    '证据不足时自动转入全面审查，已计入上限，可能产生费用，仅本次授权。'
                                  : ['coverage', 'focused'].includes(plan.mode)
                                    ? ' Token。首轮最多 ' +
                                      plan.first +
                                      '，单次补查最多 ' +
                                      plan.fill +
                                      ' Token。补查包含关联内容，可能产生额外费用，仅本次授权。' +
                                      (plan.audit
                                          ? '最后用笔记、相关片段和后台关联生成玩法与影响解析，最多追加一次，已计入上限。'
                                          : '') +
                                      (plan.extra
                                          ? '标签初筛后对最多 ' +
                                            plan.reviewLimit +
                                            ' 个疑点定向复核，已计入上限。'
                                          : '')
                                    : ' Token。仅在额度内重试一次临时故障。可能产生费用，仅本次授权。') +
                          (plan.intensive
                              ? '按来源分批。同一面板取消或失败后，重新选择相同内容并开始，可复用已验证步骤。每次重新裁决。关闭面板清空缓存。'
                              : plan.hybrid
                                ? '混合模式按需复核，思考开关仅适用于 DeepSeek。'
                                : '')
                    : '本次约 ' +
                          plan.chars +
                          ' 字符，最多 ' +
                          plan.batches.length +
                          ' 次请求，可能产生费用。本面板内再次检查相同接口和模型时不再询问。',
            ),
            row(
                button('确认发送', () => answer(true), 'ci-primary'),
                button('取消', () => answer(false)),
            ),
        );
    });
}
