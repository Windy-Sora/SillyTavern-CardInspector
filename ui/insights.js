import { el } from './dom.js';

function fold(title) {
    const box = el('details', '', 'ci-report-info');
    box.append(el('summary', title));
    return box;
}
function locations(refs, at) {
    const labels = refs.map(
        ({ fragment, start }) =>
            at(fragment) + ' 第' + fragment.text.slice(0, start).split('\n').length + '行',
    );
    return el('small', '依据 · ' + [...new Set(labels)].join('、'));
}

export function insightView(info, at) {
    if (info.notice) return el('small', info.notice);
    const panel = el('section', '', 'ci-finding');
    panel.append(el('strong', '玩法速览'), el('p', info.overview));
    const details = fold('展开卡片解析 · 含剧透');
    details.append(locations(info.refs, at));
    for (const item of info.sections) {
        const chapter = fold(item.title);
        chapter.append(el('p', item.text), locations(item.refs, at));
        details.append(chapter);
    }
    if (info.sections.length < 4) details.append(el('small', '部分章节缺少有效引用，已省略。'));
    panel.append(details);
    if (info.impacts.length || info.missing) {
        const risks = fold('雷点影响 · ' + info.impacts.length + ' 项已解析');
        risks.append(el('small', '局部、明显、核心表示对玩法的影响范围，避雷结论见顶部。'));
        for (const hit of info.impacts) {
            const box = fold(hit.label + ' · ' + hit.grade);
            if (hit.reason) box.append(el('p', hit.reason));
            for (const [title, value] of hit.fields) box.append(el('div', title + ' · ' + value));
            box.append(locations(hit.refs, at));
            risks.append(box);
        }
        if (info.missing) risks.append(el('small', info.missing + ' 个标签未完成解析，详见下方审查证据。'));
        panel.append(risks);
    }
    if (info.usage && !info.usage.missing)
        details.append(
            el(
                'small',
                '最后一次解析用量 · ' +
                    (info.usage.inputTokens + info.usage.outputTokens).toLocaleString('zh-CN') +
                    ' Token，已计入总量',
            ),
        );
    return panel;
}
