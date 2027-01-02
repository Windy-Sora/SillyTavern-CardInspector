import { firstRequest } from '../app/preflight.js';
import { CapacityError } from '../app/capacity.js';
import { capacityNotice } from './capacity.js';
import { attemptPlan } from '../app/deep-session.js';
import { reportCopy } from './report-copy.js';
import { tr, reportLocale } from './locale.js';
import { reviewer } from '../app/review.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { summary, consent } from './summary.js';
import { scan } from '../app/scan.js';
import { missingInput, InspectionInputError } from '../app/inspection-input.js';
import { showReport } from './report.js';
import { showDeep } from './deep.js';
import { workbench } from '../app/workbench.js';
import { showWorkbench } from './workbench.js';
import { confirmReview } from './semantic.js';
import { el, button } from './dom.js';
export function actions({ root, reader, rules, signal, back, revision, ai, selection, unavailable }) {
    const risks = rules.filter((r) => !r.positive);
    const repair = async () => {
        root.replaceChildren(el('p', tr('正在读取已保存版本…')), button(tr('返回选材'), back));
        try {
            const session = await workbench(revision.revisionReader, selection(), risks, signal);
            if (!signal.aborted)
                showWorkbench(root, session, revision.download, back, signal, revision.importer);
        } catch {
            if (!signal.aborted)
                root.replaceChildren(
                    el('p', tr('无法读取已保存版本，请刷新后重试')),
                    button(tr('返回选材'), back),
                );
        }
    };
    async function run(mode, resume = false, only) {
        const indexed = [
            'avoid',
            'oneshot',
            'categories',
            'quick',
            'standard',
            'hybrid',
            'intensive',
            'extreme',
            'coverage',
            'focused',
        ].includes(mode);
        const deep = mode === 'full' || mode === 'deep';

        const status = el('p');
        root.replaceChildren(status, button(tr('取消'), back));
        try {
            const chosen = selection();
            const onSource = (i, n) => {
                status.textContent = tr('正在检查来源 ') + (i + 1) + ' / ' + n;
            };
            const sessions = mode === 'focused' ? ai.sessions : null;
            const options = {
                selection: chosen,
                reader: revision.revisionReader,
                signal,
                rules,
                policy: ai.policy,
                strictness: ai.strictness,
                progress: onSource,
            };
            if (sessions && unavailable) throw new InspectionInputError('无法核对已保存的材料，未发起请求。');
            const job = sessions ? await sessions.prepare(options, resume) : null;
            const report =
                job?.report ??
                (await scan(reader, { ...chosen, deep, indexed, mode }, rules, signal, onSource));
            if (unavailable) missingInput(report, tr('部分书目不可用，扫描仅覆盖确认清单'));
            if (signal.aborted) return;
            if (indexed || mode === 'full') {
                async function layered() {
                    const plan = job ? attemptPlan(job, only) : analysisPlan(report, mode);
                    const route = await ai.resolve();
                    if (signal.aborted) return;
                    const allowed = await consent(
                        root,
                        route.title,
                        plan,
                        signal,
                        sessions?.info(),
                        resume,
                        resume ? null : () => firstRequest(plan, report, rules, reportLocale()),
                    );
                    if (signal.aborted || !allowed) return;
                    const stages = {
                        retry: tr('等待重试'),
                        probe: tr('核对所选标签'),
                        repair: tr('补查回执与引用'),
                        oneshot: tr('全量一次提交'),
                        overview: tr('全量核查'),
                        insights: tr('整理玩法与雷点影响'),
                        fill: tr('补查未验证项'),
                        quick: tr('快速检查'),
                        blind: tr('独立查漏'),
                        support: tr('核查成立依据'),
                        counter: tr('查找反证'),
                        verdict: tr('最终裁决'),
                        extract: tr('摘录事实'),
                        judge: tr('合并证据并裁决'),
                        review: tr('复核争议'),
                    };
                    let pausing = false;
                    const pause = button(tr('暂停'), () => {
                        pausing = true;
                        pause.disabled = true;
                        status.textContent = tr('正在暂停，等待当前请求结束…');
                    });
                    const cancel = button(sessions ? tr('取消并清除断点') : tr('取消'), () => {
                        sessions?.discard();
                        back();
                    });
                    root.replaceChildren(status, ...(sessions ? [pause] : []), cancel);
                    const language = reportLocale();
                    const request = {
                        only: plan.only,
                        ...options,
                        report,
                        plan,
                        cache: ai.cache,
                        route: { ...route, reportLanguage: language },
                        paused: () => pausing,
                        progress: (stage, i, n, verified) => {
                            if (pausing) return;
                            status.textContent =
                                stages[stage] +
                                tr(' · 第 ') +
                                i +
                                tr(' 次请求（上限 ') +
                                n +
                                tr('）') +
                                (verified
                                    ? ' · ' + verified.verified + '/' + verified.total + tr(' 项已核实')
                                    : '');
                        },
                    };
                    if (job) status.textContent = tr('正在核对已保存的材料…');
                    const result = job ? await sessions.run(job, request) : await analyze(request);
                    return result && { ...result, reportLanguage: language };
                }
                const result = indexed
                    ? await layered()
                    : await ai.inspect(
                          report,
                          rules,
                          ai.resolve,
                          (title, plan) => consent(root, title, plan, signal),
                          signal,
                          (i, n) => {
                              status.textContent = tr('AI 检查 · 已完成 ') + i + ' / ' + n;
                              if (!root.contains(status))
                                  root.replaceChildren(status, button(tr('取消'), back));
                          },
                      );
                if (signal.aborted) return;
                if (!result) return back();
                const render = () =>
                    summary(root, result, report, {
                        storageFailed: sessions?.storageFailed?.(),
                        pending: sessions?.info(),
                        resume: sessions?.info() ? (stage) => run('focused', true, stage) : null,
                        onlyLikes: !risks.length,
                        riskLabels: new Set(risks.map((rule) => rule.label)),
                        strictness: ai.strictness,
                        fullCheck: mode === 'avoid' ? () => run('oneshot') : null,
                        back,
                        repair,
                        deep: () => showDeep(root, report, render, tr('返回报告'), result.reportLanguage),
                    });
                return render();
            }
            if (deep) return showDeep(root, report, back);
            if (mode === 'local') return showReport(root, report, back);
            const route = await ai.resolve();
            if (signal.aborted) return;
            const review = reviewer(route.client);
            confirmReview(
                root,
                report,
                rules,
                async (plan) => {
                    status.textContent = tr('复核中…');
                    root.replaceChildren(status, button(tr('取消'), back));
                    try {
                        const result = await review(plan, signal, (i, n) => {
                            status.textContent = tr('已复核 ') + i + ' / ' + n;
                        });
                        if (!signal.aborted) showReport(root, result, back);
                    } catch {
                        if (!signal.aborted)
                            root.replaceChildren(el('p', tr('语义复核未完成')), button(tr('返回重试'), back));
                    }
                },
                back,
                route,
            );
        } catch (error) {
            if (signal.aborted) return;
            const inputError = error instanceof InspectionInputError;
            root.replaceChildren(
                el(
                    'p',
                    error instanceof CapacityError
                        ? capacityNotice(error)
                        : inputError
                          ? reportCopy().notice(error.message)
                          : tr('检查未完成，请重试'),
                    'ci-warning',
                ),
                button(inputError ? tr('返回选材') : tr('返回重试'), back),
            );
        }
    }
    return { run, repair };
}
