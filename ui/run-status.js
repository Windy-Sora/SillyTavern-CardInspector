import { el, button } from './dom.js';
import { tr } from './locale.js';

// Keep the original dialog and AbortSignal alive while the user browses the tavern.
export function runStatus(dialog, header, tabs, dock) {
    let active = false,
        hidden = false,
        closing = false;
    const chip = button('', restore, 'ci-return');
    function restore() {
        if (!hidden || closing) return;
        chip.remove();
        hidden = false;
        dialog.showModal();
    }
    function minimize() {
        if (!active || hidden) return;
        hidden = closing = true;
        chip.disabled = true;
        document.body.append(chip);
        dialog.close();
    }
    function lock(on) {
        tabs.inert = on;
        header.querySelector('select').disabled = on;
        dock.hidden = on;
        dock.style.display = on ? 'none' : '';
    }
    function finish(message) {
        if (!active) return;
        active = false;
        lock(false);
        if (hidden) chip.textContent = 'CardInspector · ' + message;
    }
    dialog.addEventListener('cancel', (event) => {
        if (active) {
            event.preventDefault();
            minimize();
        }
    });
    return {
        get active() {
            return active;
        },
        minimize,
        restore,
        onClose() {
            if (!closing) return false;
            closing = false;
            chip.disabled = false;
            return true;
        },
        start(status, signal) {
            active = true;
            lock(true);
            const bar = el('progress');
            bar.setAttribute('aria-label', tr('请求进度'));
            const line = el('div', '', 'ci-run');
            line.append(bar, button(tr('后台运行'), minimize));
            status.after(line);
            status.setAttribute('role', 'status');
            chip.setAttribute('aria-live', 'polite');
            chip.textContent = 'CardInspector · ' + tr('检查中');
            const abort = () => finish(tr('已取消'));
            signal.addEventListener('abort', abort, { once: true });
            return {
                update(i, n) {
                    if (!active || signal.aborted) return;
                    if (n > 0) {
                        bar.max = n;
                        bar.value = i;
                    }
                    chip.textContent = 'CardInspector · ' + status.textContent;
                },
                finish(ok) {
                    signal.removeEventListener('abort', abort);
                    line.remove();
                    finish(tr(ok ? '报告已生成，点击查看' : '检查已停止，点击查看'));
                },
            };
        },
    };
}
