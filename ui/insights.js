import { reportCopy } from './report-copy.js';
import { el } from './dom.js';

const omissionReasons = {
    unsupported: '缺少材料依据',
    missing: '模型未返回',
    invalid: '正文无效',
    uncited: '引用无效',
};

function fold(title) {
    const box = el('details', '', 'ci-report-info');
    box.append(el('summary', title));
    return box;
}
function locations(refs, at, t) {
    const labels = refs.map(
        ({ fragment, start }) =>
            at(fragment) + t(' 第') + fragment.text.slice(0, start).split('\n').length + t('行'),
    );
    return el('small', t('依据 · ') + [...new Set(labels)].join(t('、')));
}

export function insightView(info, at, copy = reportCopy()) {
    const { t, label: ruleLabel } = copy;
    if (info.notice) return el('small', t(info.notice));
    const panel = el('section', '', 'ci-finding');
    panel.append(el('strong', t('玩法速览')), el('p', info.overview));
    const details = fold(t('展开卡片解析 · 含剧透'));
    details.append(locations(info.refs, at, t));
    for (const item of info.sections) {
        const chapter = fold(t(item.title));
        chapter.append(el('p', item.text), locations(item.refs, at, t));
        details.append(chapter);
    }
    for (const [reason, message] of Object.entries(omissionReasons)) {
        const titles = (info.omitted ?? [])
            .filter((item) => item.reason === reason)
            .map((item) => t(item.title));
        if (titles.length) details.append(el('div', titles.join(t('、')) + ' · ' + t(message), 'ci-place'));
    }
    panel.append(details);
    if (info.impacts.length || info.missing) {
        const risks = fold(t('雷点影响 · ') + info.impacts.length + t(' 项已解析'));
        risks.append(el('small', t('局部、明显、核心表示对玩法的影响范围，避雷结论见顶部。')));
        for (const hit of info.impacts) {
            const box = fold(ruleLabel(hit) + ' · ' + t(hit.grade));
            if (hit.reason) box.append(el('p', hit.reason));
            for (const [title, value] of hit.fields)
                box.append(el('div', t(title) + ' · ' + (value === '无法确定' ? t(value) : value)));
            box.append(locations(hit.refs, at, t));
            risks.append(box);
        }
        if (info.missing)
            risks.append(el('small', info.missing + t(' 个标签未完成解析，详见下方审查证据。')));
        panel.append(risks);
    }
    if (info.usage && !info.usage.missing)
        details.append(
            el(
                'div',
                t('最后一次解析用量 · ') +
                    copy.number(info.usage.inputTokens + info.usage.outputTokens) +
                    t(' Token，已计入总量'),
            ),
        );
    return panel;
}
