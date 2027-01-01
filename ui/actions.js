import { reviewer } from '../app/review.js';
import { analysisPlan, analyze } from '../app/pipeline.js';
import { summary, consent } from './summary.js';
import { scan } from '../app/scan.js';
import { showReport } from './report.js';
import { showDeep } from './deep.js';
import { workbench } from '../app/workbench.js';
import { showWorkbench } from './workbench.js';
import { confirmReview } from './semantic.js';
import { el, button } from './dom.js';
export function actions({ root, reader, rules, signal, back, revision, ai, selection, unavailable }) {
    const risks = rules.filter((r) => !r.positive);
    const repair = async () => {
        root.replaceChildren(el('p', '正在读取已保存版本…'), button('返回选材', back));
        try {
            const session = await workbench(revision.revisionReader, selection(), risks, signal);
            if (!signal.aborted)
                showWorkbench(root, session, revision.download, back, signal, revision.importer);
        } catch {
            if (!signal.aborted)
                root.replaceChildren(el('p', '无法读取已保存版本，请刷新后重试'), button('返回选材', back));
        }
    };
    async function run(mode) {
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
        root.replaceChildren(status, button('取消', back));
        try {
            const report = await scan(reader, { ...selection(), deep, indexed }, rules, signal, (i, n) => {
                status.textContent = '正在检查来源 ' + (i + 1) + ' / ' + n;
            });
            if (unavailable) report.gaps.push('部分书目不可用，扫描仅覆盖确认清单');
            if (signal.aborted) return;
            if (indexed || mode === 'full') {
                async function layered() {
                    const route = await ai.resolve();
                    if (signal.aborted) return;
                    let plan;
                    try {
                        plan = analysisPlan(report, mode);
                    } catch (error) {
                        if (mode !== 'oneshot') throw error;
                        root.replaceChildren(
                            el('p', '全量材料为空或超过容量限制，未提交。请检查选材或缩小范围。'),
                            button('返回选材', back),
                        );
                        return;
                    }
                    const allowed = await consent(root, route.title, plan, signal);
                    if (signal.aborted || !allowed) return;
                    const stages = {
                        probe: '核对所选标签',
                        oneshot: '全量一次提交',
                        overview: '全量核查',
                        fill: '补查未验证项',
                        quick: '快速检查',
                        blind: '独立查漏',
                        support: '核查成立依据',
                        counter: '查找反证',
                        verdict: '最终裁决',
                        extract: '摘录事实',
                        judge: '合并证据并裁决',
                        review: '复核争议',
                    };
                    root.replaceChildren(status, button('取消', back));
                    return analyze({
                        report,
                        rules,
                        plan,
                        policy: ai.policy,
                        cache: ai.cache,
                        route,
                        signal,
                        progress: (stage, i, n) => {
                            status.textContent = stages[stage] + ' · 第 ' + i + ' 次请求（上限 ' + n + '）';
                        },
                    });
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
                              status.textContent = 'AI 检查 · 已完成 ' + i + ' / ' + n;
                              if (!root.contains(status)) root.replaceChildren(status, button('取消', back));
                          },
                      );
                if (signal.aborted) return;
                if (!result) return back();
                const render = () =>
                    summary(root, result, report, {
                        onlyLikes: !risks.length,
                        riskLabels: new Set(risks.map((rule) => rule.label)),
                        strictness: ai.strictness,
                        fullCheck: mode === 'avoid' ? () => run('oneshot') : null,
                        back,
                        repair,
                        deep: () => showDeep(root, report, render, '返回报告'),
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
                    status.textContent = '复核中…';
                    root.replaceChildren(status, button('取消', back));
                    try {
                        const result = await review(plan, signal, (i, n) => {
                            status.textContent = '已复核 ' + i + ' / ' + n;
                        });
                        if (!signal.aborted) showReport(root, result, back);
                    } catch {
                        if (!signal.aborted)
                            root.replaceChildren(el('p', '语义复核未完成'), button('返回重试', back));
                    }
                },
                back,
                route,
            );
        } catch {
            if (!signal.aborted)
                root.replaceChildren(el('p', '检查未完成，请重试'), button('返回重试', back));
        }
    }
    return { run, repair };
}
