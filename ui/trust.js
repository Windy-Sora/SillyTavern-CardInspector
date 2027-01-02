import { el, button, row } from './dom.js';
import { tr } from './locale.js';

export function trustControls(grant, identity, route) {
    const box = el('div', '', 'ci-trust');
    const check = el('input');
    check.type = 'checkbox';
    const label = el('label');
    label.append(check, document.createTextNode(tr('在本面板信任此连接，接下来 5 次快速避雷免确认')));
    const limit = el('input');
    limit.type = 'number';
    limit.min = '1';
    limit.max = '20000';
    limit.step = '1';
    limit.value = '8000';
    limit.setAttribute('aria-label', tr('首轮预估输入上限'));
    const options = el('div');
    options.append(
        el('small', route.title + ' · ' + route.model),
        row(el('small', tr('首轮预估输入上限')), limit, el('small', 'Token')),
        el(
            'small',
            tr('每次最多 2 个请求、25,000 输入字符和 6,144 输出 Token。超出估算需确认，实际费用取决于模型。'),
        ),
    );
    options.hidden = true;
    check.onchange = () => {
        options.hidden = !check.checked;
    };
    box.append(label, options);
    return {
        box,
        confirm() {
            if (!check.checked) return true;
            if (!limit.value || !limit.reportValidity()) {
                limit.focus();
                return false;
            }
            grant.grant(identity, limit.valueAsNumber);
            return true;
        },
    };
}
export function grantNotice(grant) {
    const notice = el('div', '', 'ci-trust');
    if (grant.remaining)
        notice.append(
            el(
                'small',
                tr('快速免确认余 {n} 次 · 首轮 ≤ {limit} Token（估算）', {
                    n: grant.remaining,
                    limit: grant.limit,
                }),
            ),
            button(tr('撤销信任'), () => {
                grant.clear();
                notice.remove();
            }),
        );
    return notice;
}
