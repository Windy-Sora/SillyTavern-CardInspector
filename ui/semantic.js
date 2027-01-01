import { defaults, planReview } from '../app/review.js';
import { button, el, row } from './dom.js';

export function confirmReview(root, report, rules, run, back, route) {
    const fields = {};
    const form = el('div');
    const estimate = el('p');
    const submit = button('确认发送并复核', () => run(plan), 'ci-primary');
    let plan;
    function refresh() {
        try {
            const options = Object.fromEntries(
                Object.entries(fields).map(([k, input]) => [
                    k,
                    k === 'model' ? input.value.trim() : Number(input.value),
                ]),
            );
            plan = planReview(report, rules, options);
            const covered = plan.batches.reduce((n, b) => n + b.parts.length, 0);
            estimate.textContent =
                '预计覆盖 ' +
                covered +
                '/' +
                plan.total +
                ' 片段 · 最多 ' +
                plan.batches.length +
                ' 次请求 · 输入 ' +
                plan.chars +
                ' 字符 · 输出上限 ' +
                plan.output +
                ' tokens。费用按模型实际计费。';
            estimate.className = covered < plan.total ? 'ci-warning' : '';
            submit.disabled = !covered;
        } catch (e) {
            estimate.textContent = e.message;
            submit.disabled = true;
        }
    }
    for (const [key, title] of Object.entries({
        model: '检查模型',
        requests: '最多请求 1–30',
        chars: '输入字符上限 1000–1000000',
        parallel: '并发 1–3',
    })) {
        const input = el('input');
        input.type = key === 'model' ? 'text' : 'number';
        input.value = key === 'model' ? route.model : defaults[key];
        input.readOnly = key === 'model';
        input.oninput = refresh;
        fields[key] = input;
        form.append(row(el('span', title), input));
    }
    refresh();
    root.replaceChildren(
        el('h3', '发送前确认'),
        el(
            'p',
            route.title +
                '。将发送所选卡及书的可读字段（含禁用项）、启用的规则和匹配提示。不带当前聊天、预设或工具。',
        ),
        el(
            'small',
            '单批超时 90 秒。取消后服务端可能仍计费，酒馆调试日志可能包含请求正文。失败时可返回重试，已验证的相同批次会在本面板内复用。',
        ),
        form,
        estimate,
        row(submit, button('取消', back)),
    );
}

const statuses = {
    confirmed: '模型判为成立',
    forced: '强制分支',
    optional: '可选分支',
    pending: '证据待核',
    excluded: '模型排除',
};
const times = { past: '过去', current: '当前', future: '未来', unknown: '时间未明' };
export function summary(report) {
    const { reviewed, total, requests, cached } = report.semantic;
    const counts = Object.entries(statuses).map(
        ([k, v]) => v + ' ' + report.hits.filter((h) => h.state === k).length,
    );
    return el(
        'p',
        '通过校验 ' +
            reviewed +
            '/' +
            total +
            ' 片段 · 请求 ' +
            requests +
            ' 次 · 复用 ' +
            cached +
            ' 批。' +
            counts.join(' · '),
    );
}
export function judgement(hit) {
    return el(
        'p',
        [statuses[hit.state], hit.actor, hit.target, times[hit.time], hit.reason].filter(Boolean).join(' · '),
    );
}
export function heading(hit) {
    return statuses[hit.state] ?? '';
}
