import { connectionKey } from '../app/scan-session.js';
import { trustControls } from './trust.js';
import { captureSources, reportKeys, canReuseScan } from '../app/report-cache.js';
import { recordId } from './session-history.js';

import { firstRequest } from '../app/preflight.js';
import { CapacityError } from '../app/capacity.js';
import { capacityNotice } from './capacity.js';
import { attemptPlan } from '../app/deep-session.js';
import { reportCopy } from './report-copy.js';
import { tr, reportLocale, interfaceLocale } from './locale.js';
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
            const cardLabel = reader.cards().find((c) => c.id === chosen.avatar)?.label ?? chosen.avatar;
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
            const capture = captureSources(revision.revisionReader ?? reader);
            const report =
                job?.report ??
                (await scan(
                    indexed ? capture.reader : reader,
                    { ...chosen, deep, indexed, mode },
                    rules,
                    signal,
                    onSource,
                ));
            if (unavailable) missingInput(report, tr('部分书目不可用，扫描仅覆盖确认清单'));
            if (signal.aborted) return;
            if (indexed || mode === 'full') {
                let keys = {},
                    model;
                async function layered() {
                    const plan = job ? attemptPlan(job, only) : analysisPlan(report, mode);
                    const route = await ai.resolve();
                    if (signal.aborted) return;
                    model = route.model;
                    if (!resume && !unavailable && !report.inputErrors.length && !report.gaps.length)
                        keys = await reportKeys({
                            selection: chosen,
                            versions: job?.versions ?? capture.versions,
                            version: mode === 'focused' ? 'M16.9-deep-v1' : undefined,
                            mode,
                            rules,
                            policy: ai.policy,
                            strictness: ai.strictness,
                            route,
                            locale: interfaceLocale(),
                            choice: ai.config?.choice,
                        });
                    const matches = await ai.history?.find(keys);
                    if (signal.aborted) return;
                    const identity = connectionKey(route, ai.config.choice);
                    const eligible =
                        mode === 'avoid' &&
                        identity &&
                        keys[reportLocale()] &&
                        !sessions &&
                        !ai.sessions?.info() &&
                        ai.trust;
                    const preview = resume ? null : () => firstRequest(plan, report, rules, reportLocale());
                    const skip =
                        eligible && !matches?.[reportLocale()] && ai.trust.use(identity, plan, preview());
                    const controls = {};
                    if (eligible && !skip) controls.trust = trustControls(ai.trust, identity, route);
                    const reuse = el('input');
                    reuse.type = 'checkbox';
                    if (plan.batches && identity && mode === 'focused' && !resume && ai.batches) {
                        reuse.checked = !Object.values(matches ?? {}).some(Boolean);
                        controls.reuse = el('label');
                        controls.reuse.append(
                            reuse,
                            document.createTextNode(tr('复用本面板中内容和上下文相同的已核实批次')),
                        );
                    }
                    const allowed =
                        skip ||
                        (await consent(
                            root,
                            route.title,
                            plan,
                            signal,
                            sessions?.info(),
                            resume,
                            preview,
                            matches,
                            controls,
                        ));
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
                    const activity = ai.task?.start(status, signal);
                    let reused = 0,
                        skippedInput = 0;
                    const memory = controls.reuse
                        ? {
                              cache: ai.batches,
                              use: reuse.checked,
                              scope: [identity, chosen, language, ai.strictness, ai.policy, rules],
                              hit: (tokens) => {
                                  skippedInput += tokens;
                                  reused++;
                                  status.textContent = tr('已复用 {n} 批', { n: reused });
                                  activity?.update();
                              },
                          }
                        : null;
                    const request = {
                        only: plan.only,
                        ...options,
                        report,
                        plan,
                        cache: ai.cache,
                        route: { ...route, reportLanguage: language, memory },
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
                            activity?.update(i, n);
                        },
                    };
                    if (job) status.textContent = tr('正在核对已保存的材料…');
                    let result;
                    try {
                        result = job ? await sessions.run(job, request) : await analyze(request);
                        return (
                            result && {
                                ...result,
                                reportLanguage: language,
                                reused,
                                skippedInput,
                                batchCount: memory ? plan.batches.length : 0,
                            }
                        );
                    } finally {
                        activity?.finish(!!result && !result.errors?.length);
                    }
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
                const savings = result.batchCount
                    ? tr('复用 {hits}/{total} 批 · 预计省去约 {tokens} 个初审输入 Token', {
                          hits: result.reused,
                          total: result.batchCount,
                          tokens: result.skippedInput.toLocaleString(),
                      })
                    : '';
                const render = () => {
                    const snapshot = summary(root, result, report, {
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
                    if (savings) root.prepend(el('small', savings, 'ci-savings'));
                    return snapshot;
                };
                const snapshot = render();
                ai.history?.record(recordId(), {
                    model,
                    key: keys[result.reportLanguage],
                    incomplete: unavailable || !canReuseScan(result, report, mode),
                    avatar: cardLabel,
                    title: tr(
                        { avoid: '快速避雷', oneshot: '全量检查', focused: '深度审查' }[mode] ?? '基础检查',
                    ),
                    ...snapshot,
                    details: [
                        tr('已检查的规则') + ' · ' + rules.map((r) => r.label).join(tr('、')),
                        ...(savings ? [savings] : []),
                        snapshot.details,
                    ].join('\n'),
                });
                return;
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
