import { createImport } from '../app/import-copy.js';
import { parseCopy } from '../domain/import-plan.js';
import { button, el, row } from './dom.js';

function list(rows) {
    const box = el('section');
    const states = { planned: '未写入', uncertain: '待核实', verified: '回读一致' };
    for (const r of rows) {
        const label =
            r.kind === 'card' ? '新角色' : (r.primary ? '绑定主书' : '独立附加书') + ' · ' + r.count + ' 条';
        box.append(el('div', label + ' · ' + states[r.state]), el('small', r.actual ?? r.name));
    }
    return box;
}

export function openImport(parent, port, source) {
    const dialog = el('dialog', '', 'ci-panel');
    const controller = new AbortController();
    const close = button('关闭', () => dialog.close());
    const body = el('div');
    const header = row(el('h3', '新建副本与独立世界书'), close);
    dialog.append(header, body);
    parent.append(dialog);
    const stop = () => {
        controller.abort();
        dialog.remove();
    };
    parent.closest('dialog')?.addEventListener('close', stop, { once: true, signal: controller.signal });
    dialog.onclose = stop;
    dialog.showModal();
    let locked = false;
    dialog.oncancel = (e) => {
        if (locked) e.preventDefault();
    };
    async function preview(load) {
        body.replaceChildren(el('p', '正在校验…'));
        try {
            const job = await createImport(port, load, controller.signal);
            if (controller.signal.aborted) return;
            const ledger = el('div');
            const status = el('p');
            const commit = button(
                '确认创建新副本',
                async () => {
                    if (locked) return;
                    locked = true;
                    close.disabled = commit.disabled = true;
                    status.textContent = '正在核对来源并创建副本，请勿关闭页面…';
                    try {
                        await job.run();
                        status.textContent =
                            '副本及绑定已回读核对。当前聊天未切换。保存其他编辑后刷新酒馆，再打开新角色。';
                        commit.remove();
                    } catch (e) {
                        status.textContent = e.message + '。已尝试写入的项目只会重新核对，不会重复写入。';
                        status.className = 'ci-warning';
                        commit.textContent = '核对并继续';
                    } finally {
                        locked = false;
                        close.disabled = commit.disabled = false;
                        ledger.replaceChildren(list(job.receipt()));
                    }
                },
                'ci-primary',
            );
            ledger.append(list(job.receipt()));
            body.replaceChildren(
                el(
                    'p',
                    '只创建下列新对象。不会改写原卡、全局书或原聊天。仅导入信任的文件，卡载扩展会随副本保留。',
                ),
                el('small', '主书先单独创建，再将新角色绑定到副本。附加书仅复制。'),
                el('p', job.warnings.join(' · '), 'ci-warning'),
                ledger,
                status,
                commit,
            );
        } catch (e) {
            body.replaceChildren(el('p', e.message, 'ci-warning'));
        }
    }
    if (source) {
        preview(source);
        return;
    }
    const file = el('input');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.onchange = async () => {
        const selected = file.files[0];
        if (!selected) return;
        if (selected.size > 16000000) {
            body.append(el('p', '文件超过 16 MB'));
            return;
        }
        await preview(async () => parseCopy(await selected.text()));
    };
    body.append(el('p', '选择已修正的角色卡 JSON。确认前只在本地准备副本。'), file);
    const recent = port.recent();
    if (recent.length) {
        const history = el('details');
        history.append(
            el('summary', '本标签页最近的创建清单'),
            el(
                'small',
                '中断后先核对待确认对象。放弃导入时，只手动清理已确认属于本次且未被引用的新对象。先处理新角色，再处理新书。',
            ),
        );
        for (const rows of recent) history.append(list(rows));
        body.append(history);
    }
}
