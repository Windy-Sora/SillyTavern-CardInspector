import { estimateModes } from '../app/mode-estimate.js';
import { tr, reportLocale } from './locale.js';
import { el } from './dom.js';

function reasons() {
    return {
        fits: tr('快速首轮可放下全部片段。'),
        coverage: tr('一次提交全部材料，避免抽样遗漏。'),
        budget: tr('材料较大，先抽查更省用量。'),
        automation: tr('含 Ruby 后台任务，适合逐项核对。'),
        split: tr('可分批核查较大的材料。'),
    };
}

export function modeEstimate(modes) {
    const note = el('small', '', 'ci-estimate');
    note.setAttribute('role', 'status');
    const slots = [...modes.children].map((button) => {
        const label = el('span', '', 'ci-estimate-value');
        button.append(label);
        return { button, label, name: button.textContent };
    });
    let timer, active;
    function cancel() {
        clearTimeout(timer);
        active?.abort();
        active = null;
    }
    function render(result, message) {
        const { advice, estimates } = result ?? {};
        for (const { button, label } of slots) {
            const mode = button.dataset.mode;
            const stats = estimates?.[mode];
            button.classList.toggle('ci-suggested', advice?.mode === mode);
            label.textContent = !stats
                ? ''
                : stats.tokens
                  ? '≈' + stats.tokens.toLocaleString()
                  : stats.blocked
                    ? tr('超出预算')
                    : '—';
        }
        const name = slots.find((s) => s.button.dataset.mode === advice?.mode)?.name;
        note.textContent =
            message ??
            tr('首轮输入估算（Token），不含输出和后续请求。') +
                (name
                    ? tr('推荐{mode}，{reason}', { mode: name, reason: reasons()[advice.reason] })
                    : tr('请减少选材或标签后重试。'));
    }
    function schedule(reader, selection, rules, unavailable) {
        cancel();
        if (!rules.length) return render(null, '');
        const missing = tr('材料不完整，暂不推荐检查方式。');
        if (unavailable) return render(null, missing);
        render(null, tr('正在本地估算首轮输入…'));
        const task = (active = new AbortController());
        timer = setTimeout(async () => {
            try {
                const result = await estimateModes(reader, selection, rules, reportLocale(), task.signal);
                if (!task.signal.aborted) render(result, result ? undefined : missing);
            } catch {
                if (!task.signal.aborted) render(null, tr('暂时无法估算，请在发送前确认。'));
            }
        }, 300);
    }
    return { note, schedule, cancel };
}
