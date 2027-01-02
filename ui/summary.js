import { duplicateNotice } from './session-history.js';

import { transportNotice, capacityNotice, estimateLabel } from './capacity.js';
import { originalRange, originalLine } from '../domain/regex-prose.js';
import { recoveryButtons } from './recovery-controls.js';
import { reportCopy } from './report-copy.js';
import { tr, reportLocale, reportLanguageChoice, setReportLanguage } from './locale.js';
import { insightView } from './insights.js';
import { helpButton } from './help.js';
import { levels } from '../domain/rating.js';
import { allowances } from '../domain/policy.js';
import { el, button, row, select } from './dom.js';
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
function feedback(copyText, result, key, title) {
    const { t } = copyText;
    const marks = (result.localMarks ??= new Set());
    const control = button('', () => {
        if (marks.has(key)) marks.delete(key);
        else marks.add(key);
        refresh();
    });
    function refresh() {
        control.textContent = marks.has(key) ? t('取消标记 · ') + title : t('标记') + title;
        control.setAttribute('aria-pressed', String(marks.has(key)));
    }
    refresh();
    return control;
}
function appendExplanations(copyText, parent, group) {
    const { t, label: ruleLabel } = copyText;
    const notes = explanationsFor(
        group.filter((h) => !['T166', 'T299'].includes(h.rule.id)),
        ruleLabel,
    );
    if (!notes.length) return;
    const fold = el('details', '', 'ci-reasons');
    fold.append(el('summary', t('AI 判定说明') + (notes.length > 1 ? ' · ' + notes.length : '')));
    for (const { text, labels } of notes) {
        if (group.length > 1) fold.append(el('small', labels.join(t('、'))));
        fold.append(el('p', copyText.explanation(text), 'ci-explanation'));
    }
    parent.append(fold);
}
function copyPosition(copyText, fragment, start, end) {
    const { t } = copyText;
    const copy = button(t('复制位置'), async () => {
        try {
            await navigator.clipboard.writeText(
                fragment.id + ' · ' + fragment.path + ' [' + start + ',' + end + ')',
            );
            copy.textContent = t('已复制位置');
        } catch {
            copy.textContent = t('请手动复制上方位置');
        }
    });
    return copy;
}

function evidence(copyText, group, at, tasks, result, copies) {
    const { t, label: ruleLabel } = copyText;
    const hit = group[0];
    const { fragment: f, start, end } = hit;
    const box = el('details');
    const standard = f.kind === 'card' && !f.format;
    const field = standard ? fields[f.path.slice(6)] : null;
    const greeting = standard && f.path.match(/^\/data\/alternate_greetings\/(\d+)$/);
    const places = [f, ...(copies?.get(f) ?? [])];
    const where =
        (field && t(field)) ||
        (greeting
            ? t('备选开场 ') + (Number(greeting[1]) + 1)
            : places
                  .map((place) =>
                      at(place)
                          .replace(/ \/ content$/, '')
                          .replace(/ \/ content(〔禁用〕| \[disabled\])$/, '$1'),
                  )
                  .join(t('、')));
    const linked = tasks.filter((t) => t.enabled && (t.prompts.includes(f) || t.inputs.includes(f)));
    const hint = f.replacement ? t(' · 正则替换文本 · AI 判定') : linked.length ? t(' · Ruby 后台引用') : '';
    const line = originalLine(f, start);
    const range = originalRange(f, start, end);
    const card = el('article', '', 'ci-finding');
    for (const { state, labels } of tagRows(group, ruleLabel)) {
        const line = el('div', '', 'ci-hit');
        line.append(el('small', t(states[state] ?? state)));
        for (const label of labels) line.append(el('span', label, 'ci-risk-tag'));
        card.append(line);
    }
    card.append(el('small', where + t(' · 第 {line} 行', { line: line }) + hint, 'ci-place'));
    const scopes = new Set(
        group
            .filter((h) => h.impact)
            .map(
                (h) =>
                    ruleLabel(h.rule) +
                    ' · ' +
                    copyText.impact(h.impact) +
                    (h.rangeUnknown ? t(' · 范围待核') : ''),
            ),
    );
    for (const text of scopes) card.append(el('div', text, 'ci-impact'));
    const protectedFinding = group.some((h) => ['T166', 'T299'].includes(h.rule.id));
    if (protectedFinding) card.append(el('small', t('涉及未成年人安全，仅显示风险类别和位置。')));
    else appendExplanations(copyText, card, group);
    const summary = el('summary', f.format ? t('定位与反馈') : t('依据与原文位置'));
    box.className = 'ci-evidence';
    box.append(summary);
    card.append(box);
    box.ontoggle = () => {
        box.replaceChildren(summary);
        if (!box.open) return;
        if (linked.length) box.append(el('p', t('已启用的后台任务可能读取此处，详见「查看后台关联」。')));
        const related = new Set();
        const feedbackKeys = new Map();
        for (const item of group) {
            const prefix = group.length > 1 ? ruleLabel(item.rule) + ' · ' : '';
            if (!protectedFinding && !item.summary)
                box.append(
                    el(
                        'p',
                        prefix + (f.format ? t('扩展中的字面线索，仅做本地检查。') : t('暂无判定摘要。')),
                    ),
                );
            for (const extra of item.support?.slice(1) ?? []) {
                const lineNumber = originalLine(extra.fragment, extra.start);
                for (const source of [extra.fragment, ...(copies?.get(extra.fragment) ?? [])])
                    related.add(at(source) + t(' · 第 {line} 行', { line: lineNumber }));
            }
            feedbackKeys.set(ruleLabel(item.rule), item);
        }
        for (const place of related) box.append(el('div', t('关联依据 · ') + place));
        box.append(
            row(
                ...[...feedbackKeys].map(([label, item]) =>
                    feedback(copyText, result, item, feedbackKeys.size > 1 ? label + t('误报') : t('误报')),
                ),
            ),
        );
        if (f.format) return;
        for (const place of places)
            box.append(
                row(
                    el('small', place.id + ' · ' + place.path + ' · ' + range.start + '–' + range.end),
                    copyPosition(copyText, place, range.start, range.end),
                ),
            );
        if (protectedFinding) return;
        const reveal = button(t('查看原文片段（可能剧透或含敏感内容）'), () => {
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
function coverageDetails(copyText, { rows, initial, remaining, review }) {
    const { t } = copyText;
    const panel = el('details');
    const kinds = { field: t('角色字段'), entry: t('书目'), task: t('Ruby 任务') };

    const status = {
        read: t('已核对'),
        record: t('记录'),
        conditional: t('条件推进'),
        generate: t('主动生成'),
        uncertain: t('待核'),
    };
    const counts = Object.entries(kinds).map(([kind, name]) => {
        const items = rows.filter((r) => r.kind === kind);
        return name + ' ' + items.filter((r) => r.type).length + '/' + items.length;
    });
    panel.append(
        el('summary', counts.join(' · ')),
        el(
            'p',
            t('首轮通过 ') +
                initial +
                t(' 项，补查通过 ') +
                (rows.length - initial - remaining.length) +
                t(' 项。引用已核对不代表风险无遗漏。'),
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
                t('定向复核通过 ') +
                    review.verified.length +
                    '/' +
                    review.selected.length +
                    t(' 项，更新 ') +
                    review.changes.length +
                    t(' 项。') +
                    (review.changes.length
                        ? t('更新编号 ') + review.changes.map(display).join(t('、')) + t('。')
                        : '') +
                    (review.skipped ? t('另有 ') + review.skipped + t(' 项超出复核上限，仅保留初审。') : ''),
            ),
        );
    for (const diff of review?.disagreements ?? []) {
        panel.append(
            el(
                'small',
                diff.id +
                    t(' 用途有分歧，初审为') +
                    status[diff.initial] +
                    t('，复核为') +
                    status[diff.second] +
                    t('。'),
            ),
        );
    }
    for (const item of rows.filter((r) => r.kind === 'task' || !r.type)) {
        panel.append(
            el(
                'p',
                display(item.id) +
                    (item.prompts?.length ? ' → ' + item.prompts.map(display).join(t('、')) : '') +
                    (item.manual ? t(' · 手动') : item.gated ? t(' · 有触发门槛') : '') +
                    ' · ' +
                    (status[item.type] ?? t('未验证')),
            ),
        );
    }
    return panel;
}
function diagnostics(copyText, root, result, report, at, riskLabels) {
    const { t, label: ruleLabel } = copyText;
    const { limits, excluded } = result;
    if (report.localHints?.length) {
        const details = el('details');
        details.append(el('summary', t('本地扩展关键词（不计入评级）')));
        details.append(
            el('small', t('仅表示字面匹配，可能来自按钮、注释或代码。可提取的正则剧情由 AI 另行判断。')),
        );
        const locations = new Set(report.localHints.map((h) => at(h.fragment) + ' · ' + ruleLabel(h.rule)));
        for (const text of [...locations].slice(0, 30)) details.append(el('div', text));
        if (locations.size > 30) details.append(el('small', t('仅展示前 30 处。')));
        root.append(details);
    }
    const categories = result.categories?.filter((item) => !riskLabels || riskLabels.has(item.label));
    if (categories?.length) {
        const section = el('details');

        section.append(el('summary', t('分类结果 · ') + categories.length + t(' 项')));
        for (const item of categories)
            section.append(el('p', ruleLabel(item) + ' · ' + t(states[item.state] ?? item.state)));
        root.append(section);
    }
    if (report.degraded?.length)
        root.append(
            el('p', t('本地辅助分析 · ') + [...new Set(report.degraded)].map(copyText.notice).join(' · ')),
        );
    const notes = [...new Set([...limits, ...(report.notes ?? [])])];
    if (notes.length) root.append(el('p', notes.map(copyText.notice).join(' · ')));
    root.append(
        el('small', t('已选 ') + report.sources.length + t(' 个来源 · 模型排除 ') + excluded + t(' 处')),
    );
    const receipt = result.decision?.receipt;
    if (receipt)
        root.append(
            el('p', t('抽查回执 · 已确认 ') + receipt.received + ' / ' + receipt.expected + t(' 项材料')),
        );
    if (result.coverage) root.append(coverageDetails(copyText, result.coverage));
    if (result.usage) {
        const u = result.usage;
        if (result.expected) {
            const names = {
                extract: t('摘录'),
                blind: t('盲读'),
                support: t('成立依据'),
                counter: t('反证'),
                verdict: t('裁决'),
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
                        t('（复用 ') +
                        (stage?.cached ?? 0) +
                        t('）')
                    );
                });
            root.append(el('small', coverage.join(' · ')));
        }
        root.append(
            el(
                'p',
                copyText.requests(u.calls) +
                    (u.retries ? t('其中重试 ') + u.retries + ' · ' : '') +
                    (u.missing ? t('用量不完整') : u.inputTokens + u.outputTokens + t(' Token')) +
                    (result.reasons?.length
                        ? t(' · 复核依据 ') + result.reasons.map(copyText.notice).join(t('、'))
                        : ''),
            ),
        );
    }
    if (result.exempt?.length) {
        const section = el('details');
        section.append(el('summary', t('已排除 ') + result.exempt.length + t(' 处（范围或豁免）')));
        for (const h of result.exempt) {
            section.append(
                el(
                    'p',
                    ruleLabel(h.rule) +
                        ' · ' +
                        (h.exception === 'outside'
                            ? t('范围外 · ') + copyText.impact(h.impact)
                            : t(allowances[h.exception])) +
                        ' · ' +
                        at(h.fragment),
                ),
            );
            appendExplanations(copyText, section, [h]);
        }
        root.append(section);
    }
}

export function summary(
    root,
    result,
    report,
    {
        back,
        repair,
        deep,
        fullCheck,
        resume,
        storageFailed,
        pending,
        onlyLikes = false,
        riskLabels,
        strictness = 'standard',
    },
) {
    const copyText = reportCopy(result.reportLanguage);
    const { t } = copyText;
    const at = location(report, t);
    const events = groupEvidence(result.findings, strictness, report.copies);
    const [title, tone] = headline(result, onlyLikes, strictness);
    const hero = el('div', '', 'ci-verdict ci-' + tone);
    const heading = el('h3', t(title));
    hero.lang = copyText.locale;
    heading.tabIndex = -1;
    hero.append(row(heading, helpButton('report')));
    if (onlyLikes) hero.append(el('div', t('本次只查喜好，未进行避雷判断。')));
    if (result.previousCalls)
        hero.append(
            el('small', t('本次复用已核实条目 ') + result.reused + t(' · 此前请求 ') + result.previousCalls),
        );
    if (events.length) {
        const labels = new Set(result.findings.map((h) => h.rule.id));
        hero.append(el('div', copyText.stats(labels.size, events.length)));
    }
    if (tone === 'clear' && events.length)
        hero.append(el('small', t('宽松模式保留可选分支和待核线索，未计入评级。')));
    hero.append(el('small', (onlyLikes ? '' : t(levels[strictness]) + ' · ') + scopeNote(result, t)));
    root.replaceChildren(hero);
    const outside = result.exempt?.filter((h) => h.exception === 'outside').length;
    if (outside) root.append(el('small', outside + t(' 处不在所选范围内，可在「检查范围与用量」查看。')));
    const insights = result.insights ? insightView(result.insights, at, copyText) : null;
    if (insights) root.append(insights);
    if (result.errors.length)
        root.append(el('p', result.errors.map(copyText.notice).join(' · '), 'ci-warning'));
    if (storageFailed)
        root.append(el('p', t('浏览器存储异常，断点可能未保存或清除。请先保留此页面。'), 'ci-warning'));
    if (resume) root.append(...recoveryButtons(pending, resume, t));
    const list = el('div', '', 'ci-findings');
    let n = 0;
    const more = button(t('查看更多位置'), next);
    function next() {
        more.remove();
        for (const group of events.slice(n, n + 10))
            list.append(evidence(copyText, group, at, report.deep.ruby.tasks, result, report.copies));
        n += 10;
        if (n < events.length) list.append(more);
    }
    next();
    root.append(list);
    root.append(
        row(button(t('返回选材'), back), ...(fullCheck ? [button(t('进行全量检查'), fullCheck)] : [])),
    );
    const info = el('details', '', 'ci-report-info');
    const u = result.usage;
    const cost = u && !u.missing ? ' · ' + copyText.number(u.inputTokens + u.outputTokens) + t(' Token') : '';
    info.append(el('summary', t('检查范围与用量') + cost));
    diagnostics(copyText, info, result, report, at, riskLabels);
    appendExplanations(copyText, info, result.matches ?? []);
    const tools = el('details', '', 'ci-report-info');
    tools.append(
        el('summary', t('后台关联与复查')),
        row(button(t('查看后台关联'), deep), ...(onlyLikes ? [] : [button(t('修正工作台'), repair)])),
        row(feedback(copyText, result, 'miss', t('漏报')), el('small', t('标记仅供本次复查，不上传。'))),
    );
    root.append(info, tools);
    heading.focus({ preventScroll: true });
    const dialog = root.closest('.ci-main-scroll, dialog');
    if (dialog) dialog.scrollTop = 0;
    // Cache the readable report, never raw excerpts, host objects or interactive controls.
    const lines = [scopeNote(result, t) + cost, ...result.errors.map(copyText.notice)];
    const guide = result.insights;
    if (guide) {
        if (guide.notice) lines.push(t(guide.notice));
        else {
            lines.push('', t('玩法速览'), guide.overview);
            for (const item of guide.sections) lines.push(t(item.title), item.text);
            for (const item of guide.omitted ?? [])
                lines.push(
                    t(item.title) +
                        ' · ' +
                        t(
                            {
                                unsupported: '材料不足',
                                missing: '模型未返回',
                                invalid: '正文无效',
                                uncited: '引用无效',
                            }[item.reason] ?? '材料不足',
                        ),
                );
            for (const item of guide.impacts) {
                lines.push(copyText.label(item) + ' · ' + t(item.grade), item.reason);
                for (const [title, value] of item.fields)
                    lines.push(t(title) + ' · ' + (value === '无法确定' ? t(value) : value));
            }
        }
    }
    for (const group of events) {
        const hit = group[0];
        lines.push(
            '',
            ...tagRows(group, copyText.label).map(
                ({ state, labels }) => labels.join(t('、')) + ' · ' + t(states[state] ?? state),
            ),
            at(hit.fragment) + t(' · 第 {line} 行', { line: originalLine(hit.fragment, hit.start) }),
        );
        if (!group.some((h) => ['T166', 'T299'].includes(h.rule.id))) {
            for (const note of explanationsFor(group, copyText.label))
                lines.push(copyText.explanation(note.text));
        }
    }
    return { verdict: heading.textContent, details: lines.join('\n') };
}
export function consent(
    root,
    title,
    plan,
    signal,
    pending,
    resume = false,
    preview = null,
    matches = {},
    controls = {},
) {
    return new Promise((resolve) => {
        const stop = () => resolve(false);
        signal.addEventListener('abort', stop, { once: true });
        const answer = (value) => {
            signal.removeEventListener('abort', stop);
            resolve(value);
        };
        const language = select(
            [
                ['auto', tr('跟随界面')],
                ['zh', '简体中文'],
                ['en', 'English'],
            ],
            reportLanguageChoice(),
            (next) => {
                setReportLanguage(next);
                updateEstimate();
            },
        );
        language.setAttribute('aria-label', tr('报告语言'));
        const estimate = el('p');
        const send = button(
            tr('确认发送'),
            () => {
                if (!controls.trust || controls.trust.confirm()) answer(true);
            },
            'ci-primary',
        );
        const previous = el('div');
        function updateEstimate() {
            const match = matches[reportLocale()];
            previous.replaceChildren(...(match ? [duplicateNotice(match)] : []));
            send.textContent = tr(match ? '重新检查' : '确认发送');
            const stats = preview?.();
            estimate.hidden = !stats;
            if (!stats) return;
            const over = stats.limit && stats.chars > stats.limit;
            send.disabled = Boolean(over || stats.blocked);
            estimate.className = send.disabled ? 'ci-warning' : '';
            estimate.textContent = stats.blocked
                ? tr('首轮请求无法容纳有效材料，请减少选材或雷点。')
                : over
                  ? capacityNotice({ actual: stats.chars, limit: stats.limit })
                  : estimateLabel(stats);
        }
        updateEstimate();
        if (plan.only) {
            root.replaceChildren(
                el(
                    'h3',
                    plan.only === 'review'
                        ? tr('仅复核剩余疑点 · ') + plan.targets.length
                        : tr('单独生成玩法解析'),
                ),
                el('p', title),
                row(el('span', tr('报告语言')), language),
                el(
                    'p',
                    plan.only === 'review'
                        ? tr('只发送剩余疑点和相关上下文，跳过条目补查和玩法解析。')
                        : tr('根据已核实的笔记和审查结果生成解析，保留原判定。'),
                ),
                el(
                    'p',
                    tr('最多请求 ') +
                        plan.requests +
                        tr(' 次，输入上限 ') +
                        plan.chars +
                        tr(' 字符，输出上限 ') +
                        plan.output +
                        ' Token',
                ),
                el('small', tr('本次不自动重试。上次未收到回执的请求可能重复计费。')),
                row(
                    button(tr('确认发送'), () => answer(true), 'ci-primary'),
                    button(tr('取消'), () => answer(false)),
                ),
            );
            return;
        }
        root.replaceChildren(
            el('h3', tr('确认 AI 检查')),
            previous,
            el('p', title),
            ...(pending
                ? [
                      el(
                          'p',
                          resume
                              ? tr('复用已核实条目 ') +
                                    pending.verified +
                                    '/' +
                                    pending.total +
                                    tr(' · 此前请求 ') +
                                    pending.calls +
                                    tr('。以下是本次续查的新预算。未收到回执的请求可能再次计费。')
                              : tr('确认新深度审查将替换当前断点。'),
                      ),
                  ]
                : []),
            row(el('span', tr('报告语言')), language),
            el(
                'p',
                tr(
                    '酒馆将发送所选卡和世界书文本（含禁用条目）、正则替换中提取的展示文本、规则与关联编号。不读取聊天，不发送完整扩展脚本。',
                ),
            ),
            el(
                'p',
                plan.mode
                    ? tr('本次最多 ') +
                          plan.requests +
                          tr(' 次请求，累计输入上限 ') +
                          plan.chars +
                          tr(' 字符，输出上限 ') +
                          plan.output +
                          (plan.mode === 'avoid'
                              ? tr(' Token。首轮最多 ') +
                                plan.sampleChars +
                                tr(' 输入字符。临时故障重试与疑点补查共用一次机会，最多 ') +
                                plan.reviewChars +
                                tr(' 输入字符。不会自动升级到全量。')
                              : plan.mode === 'oneshot'
                                ? tr(
                                      ' Token。一次发送所选角色文本、世界书和 Ruby 关联，脚本正文不发送。不拆分、不补查、不重试。大卡可能超出模型上下文或产生较高费用。',
                                  )
                                : plan.probe
                                  ? tr(' Token。首轮最多 ') +
                                    plan.probe.output +
                                    ' Token。' +
                                    (plan.mode === 'avoid'
                                        ? tr('发现可靠绝对雷点可提前结束。')
                                        : tr('按标签分别检查。')) +
                                    tr('证据不足时自动转入全面审查，已计入上限，可能产生费用，仅本次授权。')
                                  : ['coverage', 'focused'].includes(plan.mode)
                                    ? tr(' Token。首轮最多 ') +
                                      plan.first +
                                      tr('，单次补查最多 ') +
                                      plan.fill +
                                      tr(
                                          ' Token。临时故障或初审回执异常时，预算内最多重试两次。重试和关联补查可能产生额外费用，仅本次授权。',
                                      ) +
                                      (plan.audit
                                          ? tr(
                                                '最后用笔记、相关片段和后台关联生成玩法与影响解析，最多追加一次，已计入上限。',
                                            )
                                          : '') +
                                      (plan.extra
                                          ? tr('标签初筛后对最多 ') +
                                            plan.reviewLimit +
                                            tr(' 个疑点定向复核，已计入上限。')
                                          : '')
                                    : tr(' Token。仅在额度内重试一次临时故障。可能产生费用，仅本次授权。')) +
                          (plan.intensive
                              ? tr(
                                    '按来源分批。同一面板取消或失败后，重新选择相同内容并开始，可复用已验证步骤。每次重新裁决。关闭面板清空缓存。',
                                )
                              : plan.hybrid
                                ? tr('混合模式按需复核，思考开关仅适用于 DeepSeek。')
                                : '')
                    : tr('本次约 ') +
                          plan.chars +
                          tr(' 字符，最多 ') +
                          plan.batches.length +
                          tr(' 次请求，可能产生费用。本面板内再次检查相同接口和模型时不再询问。'),
            ),
            ...(plan.mode === 'focused' && transportNotice(plan) ? [el('p', transportNotice(plan))] : []),
            estimate,
            ...[controls.trust?.box, controls.reuse].filter(Boolean),
            row(
                send,
                button(tr('取消'), () => answer(false)),
            ),
        );
    });
}
