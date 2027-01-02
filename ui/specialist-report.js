import { captureSources, reportKeys, canReuseAnalysis } from '../app/report-cache.js';
import { recordId, duplicateNotice } from './session-history.js';

import { CapacityError, estimateInput } from '../app/capacity.js';
import { transportNotice, capacityNotice, estimateLabel } from './capacity.js';
import { usesVerdict, splitVerdict } from '../domain/specialist-templates.js';
import { el, button, row } from './dom.js';
import { tr, reportLocale, interfaceLocale } from './locale.js';
import { specialistBudget, prepareSpecialist, singleRequest, localReview } from '../app/specialist.js';
import { SpecialistError } from '../domain/specialists.js';
import { RequestError } from '../domain/request-error.js';

// Small inert Markdown subset. Text never passes through the host markdown
// pipeline: no HTML, links, images, macros, event handlers or remote loads.
function inline(tag, text) {
    const node = el(tag);
    for (const [i, part] of text.split('**').entries()) {
        if (i % 2) node.append(el('strong', part));
        else node.append(part);
    }
    return node;
}
export function renderText(text) {
    const box = el('div', '', 'ci-specialist-text');
    let table, list;
    for (const line of text.split(/\r?\n/)) {
        const t = line.trim();
        if (t.startsWith('|') && t.endsWith('|') && t.length > 2) {
            list = null;
            const cells = t
                .slice(1, -1)
                .split('|')
                .map((cell) => cell.trim());
            if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
            const tag = table ? 'td' : 'th';
            if (!table) {
                table = el('table');
                box.append(table);
            }
            const trNode = el('tr');
            for (const cell of cells) trNode.append(inline(tag, cell));
            table.append(trNode);
            continue;
        }
        table = null;
        if (/^[-*] /.test(t)) {
            if (!list) {
                list = el('ul');
                box.append(list);
            }
            list.append(inline('li', t.slice(2)));
            continue;
        }
        list = null;
        if (!t) continue;
        const heading = /^#{1,6}\s+/.exec(t);
        box.append(inline(heading ? 'h4' : 'p', t.slice(heading?.[0].length ?? 0)));
    }
    return box;
}
export function showDefinition(value) {
    const box = el('div', '', 'ci-specialist-preview');
    box.append(el('strong', value.name));
    if (value.author) box.append(el('small', value.author));
    for (const [key, text] of [
        [tr('简介'), value.description],
        [tr('审查要求'), value.instruction],
        [tr('报告格式要求'), value.output],
    ]) {
        if (text) box.append(el('small', key), el('div', text));
    }
    const opt = value.options;
    box.append(
        el(
            'small',
            [
                opt.maxOutputTokens + ' Token',
                opt.language === 'auto' ? tr('跟随报告语言') : opt.language,
                opt.citations ? tr('要求标注材料编号') : tr('自由报告'),
                opt.collapsed ? tr('默认折叠') : tr('默认展开'),
            ].join(' · '),
        ),
    );
    return box;
}
function headline(status, limited) {
    if (limited) return tr('材料关联不完整，请查看报告');
    const labels = {
        present: tr('发现相关内容'),
        optional: tr('仅可选剧情涉及'),
        unclear: tr('有疑点，待核实'),
        absent: tr('所选材料中未发现相关内容'),
    };
    return labels[status] ?? tr('结论格式不完整，请查看报告');
}

export async function reviewSpecialist(context, value, menu) {
    const { root, signal, resolve, selection, reader } = context;
    const cardLabel =
        context.catalog?.cards().find((c) => c.id === selection.avatar)?.label ?? selection.avatar;
    const entryId = recordId();
    const controller = new AbortController();
    const combined = AbortSignal.any([signal, controller.signal]);
    const leave = () => {
        controller.abort();
        menu();
    };
    const cancel = button(tr('取消'), leave);
    const retry = () => reviewSpecialist(context, value, menu);
    function failed(error) {
        if (combined.aborted) return;
        const message =
            error instanceof CapacityError
                ? capacityNotice(error)
                : error instanceof SpecialistError || error instanceof RequestError
                  ? tr(error.message)
                  : tr('专项运行失败，请检查选材与连接。');
        root.replaceChildren(
            el('h3', value.name),
            el('p', message, 'ci-warning'),
            row(button(tr('重新确认'), retry), button(tr('返回专项列表'), leave)),
        );
    }
    root.replaceChildren(el('p', tr('正在准备专项材料…')), cancel);
    try {
        const capture = captureSources(reader);
        const plan = await prepareSpecialist({
            reader: capture.reader,
            selection,
            value,
            signal: combined,
            language: reportLocale(),
        });
        combined.throwIfAborted();
        const route = await resolve();
        combined.throwIfAborted();
        const lang = plan.spec.options.language === 'auto' ? reportLocale() : plan.spec.options.language;
        const keys =
            plan.limited || selection.unavailable
                ? {}
                : await reportKeys({
                      selection,
                      versions: capture.versions,
                      mode: 'specialist',
                      template: plan.spec,
                      route,
                      locale: interfaceLocale(),
                  });
        const match = (await context.history?.find(keys))?.[lang];
        combined.throwIfAborted();
        const statusLine = el('p', tr('正在生成专项报告…'));
        let activity;
        const send = singleRequest(plan, route, (i, n) => {
            statusLine.textContent = tr('正在生成专项报告…') + ' ' + i + ' / ' + n;
            activity?.update(i, n);
        });
        async function submit() {
            root.replaceChildren(statusLine, cancel);
            activity = context.task?.start(statusLine, combined);
            try {
                const result = await send(combined);
                combined.throwIfAborted();
                showResult(result);
                activity?.finish(true);
            } catch (error) {
                activity?.finish(false);
                failed(error);
            }
        }
        function showResult(result) {
            const hasVerdict = usesVerdict(value);
            const report = hasVerdict && !plan.batches && !plan.evidence ? splitVerdict(result.text) : result;
            const details = el('details', '', 'ci-specialist-result');
            details.open = !value.options.collapsed;
            details.append(el('summary', tr('查看专项报告 · 含剧透')), renderText(report.text));
            root.replaceChildren(
                el('h3', value.name),
                el(
                    'small',
                    route.title + ' · ' + (result.tokens == null ? tr('用量未知') : result.tokens + ' Token'),
                ),
                ...(hasVerdict
                    ? [
                          el(
                              'p',
                              report.invalid
                                  ? report.text
                                      ? tr('已有可核实的线索，整体结论待核查')
                                      : tr('证据校验未通过，请核查')
                                  : headline(
                                        report.status,
                                        plan.limited && (!plan.evidence || report.status === 'absent'),
                                    ),
                              'ci-specialist-verdict',
                          ),
                      ]
                    : []),
                ...(report.text ? [details] : []),
            );
            context.history?.record(entryId, {
                model: route.model,
                key: keys[lang],
                incomplete: !!selection.unavailable || !canReuseAnalysis(report, plan, hasVerdict),
                avatar: cardLabel,
                title: value.name,
                verdict: root.querySelector('.ci-specialist-verdict')?.textContent ?? tr('专项审查'),
                details: [
                    report.partial ? tr('部分报告') : '',
                    result.tokens != null ? result.tokens + ' Token' : '',
                    report.text,
                ]
                    .filter(Boolean)
                    .join('\n'),
            });
            if (plan.batches && result.completed < result.total)
                root.append(
                    el(
                        'p',
                        tr('专项中断，仅完成 {done} / {total} 批，请勿视为完整结论。', {
                            done: result.completed,
                            total: result.total,
                        }),
                        'ci-warning',
                    ),
                );
            if (plan.limited) root.append(el('small', tr('部分辅助关联未能解析，请留意报告范围。')));
            if (report.checklist)
                root.append(
                    el(
                        'small',
                        tr('候选已核对 {done} / {total}', {
                            done: report.checklist.verified,
                            total: report.checklist.total,
                        }),
                    ),
                );
            if (report.checklist && !report.checklist.complete)
                root.append(el('small', tr('候选回执存在缺项、额外编号或判定冲突。'), 'ci-warning'));
            if (report.negative)
                root.append(
                    el(
                        'small',
                        report.negativeFailed
                            ? tr('否定复核未完成，不能排除风险。')
                            : tr('已对初判未发现的候选进行独立复核。'),
                    ),
                );
            if (report.corrected) root.append(el('small', tr('已按唯一匹配的原文纠正引用编号。')));
            if (plan.evidence)
                root.append(
                    el(
                        'small',
                        report.invalid || report.partial
                            ? report.counts
                                ? tr('引用通过 {verified} / {received} 条，未通过的记录不参与判定。', {
                                      verified: report.counts.verified,
                                      received: report.counts.received,
                                  })
                                : tr('部分引用或格式无效，已隐藏未通过的内容。')
                            : tr('已核对材料编号和引文，判断由模型提供。'),
                    ),
                );
            else if (value.options.citations) root.append(el('small', tr('编号由模型提供，未自动核验。')));
            if (result.actions?.length) {
                const controls = el('div');
                const notice = el('small', tr('仅重查选中批次，可能额外计费。'));
                let busy = false;
                for (const action of result.actions) {
                    const label = tr(action.local ? '局部复核第 {n} 批' : '重查第 {n} 批', {
                        n: action.index,
                    });
                    const retry = button(label, async () => {
                        if (busy) return;
                        busy = true;
                        notice.textContent = tr('正在核对原文片段…');
                        try {
                            const next = await action.run(combined);
                            if (!combined.aborted) showResult(next);
                        } catch {
                            busy = false;
                            if (!combined.aborted) notice.textContent = tr('复核失败，原报告已保留。');
                        }
                    });
                    controls.append(
                        row(
                            retry,
                            el(
                                'small',
                                tr('最多 {n} 次请求，{chars} 字符', {
                                    n: action.requests,
                                    chars: action.chars,
                                }),
                            ),
                        ),
                    );
                }
                root.append(notice, controls);
            }
            if (result.review) {
                const run = localReview(result, route);
                const status = el('small', tr('仅发送待核记录和附近原文，额外请求一次，可能计费。'));
                const retry = button(tr('确认局部复核') + ' (' + result.review.count + ')', async () => {
                    if (retry.disabled) return;
                    retry.disabled = true;
                    status.textContent = tr('正在核对原文片段…');
                    try {
                        const next = await run(combined);
                        if (!combined.aborted) showResult(next);
                    } catch {
                        if (!combined.aborted) status.textContent = tr('复核失败，原报告已保留。');
                    }
                });
                root.append(status, row(retry, el('small', result.review.chars + ' ' + tr('字符'))));
            }
            if (result.recovered) {
                const usage = result.reviewTokens == null ? tr('用量未知') : result.reviewTokens + ' Token';
                const caption = result.reviewFailed
                    ? tr('复核失败，原报告已保留。')
                    : tr('复核找回') + ' ' + result.recovered.length + ' / ' + result.attempted;
                const pending = result.weaker?.length
                    ? ' · ' + tr('其中待核') + ' ' + result.weaker.length
                    : '';
                root.append(el('p', caption + pending + ' · ' + tr('额外用量') + ' ' + usage));
            }
            root.append(row(button(tr('返回专项列表'), leave), button(tr('返回主界面'), context.back)));
        }
        const budget = specialistBudget(plan);
        root.replaceChildren(
            el('h3', tr('确认专项分析')),
            ...(match ? [duplicateNotice(match)] : []),
            showDefinition(value),
            ...(transportNotice(plan) ? [el('p', transportNotice(plan))] : []),
            el('p', estimateLabel(estimateInput(plan.messages))),
            el(
                'p',
                [selection.avatar, ...(selection.embedded ? [tr('内嵌书')] : []), ...selection.books].join(
                    ' · ',
                ),
            ),
            el('p', route.title.includes(route.model) ? route.title : route.title + ' · ' + route.model),
            el(
                'p',
                tr('材料数量') +
                    ' ' +
                    plan.count +
                    ' · ' +
                    budget.chars +
                    tr(' 字符，输出上限 ') +
                    budget.output +
                    ' Token',
            ),
            el(
                'small',
                budget.extra
                    ? tr(
                          '最多 {count} 次请求，可能计费。发送所选文本及关联，不读聊天。初判未发现时，每批最多追加一次复核，核对本地候选、AI 提名和独立抽样片段。',
                          { count: budget.requests },
                      )
                    : plan.batches
                      ? tr(
                            '确认后共发送 {count} 次请求，可能计费。包含所选文本、禁用条目、正则展示文本及 Ruby 关联。分批显示报告，不读聊天。',
                            { count: plan.batches.length },
                        )
                      : tr(
                            '仅发一次请求，可能计费。发送审查要求、格式要求和选材文本，含禁用条目、正则展示文本和 Ruby 关联。不读聊天，不改变基础评级。',
                        ),
            ),
        );
        if (plan.limited) root.append(el('p', tr('部分辅助关联未能解析，请留意报告范围。'), 'ci-warning'));
        root.append(row(button(tr(match ? '重新检查' : '确认发送'), submit, 'ci-primary'), cancel));
    } catch (error) {
        failed(error);
    }
}
