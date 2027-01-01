import { tr } from './locale.js';
import { helpButton } from './help.js';
import { el, button, row } from './dom.js';

const examples = {
    label: '例如：和前任暧昧',
    category: '例如：感情关系（留空默认「自定义」）',
    hints: '旧情复燃\n藕断丝连',
    definition: '例如：和玩家确定关系后，仍主动和前任调情或约会。',
    exclusions: '例如：只是归还物品、聊工作，或明确拒绝了前任。',
    subject: '例如：玩家的恋爱对象',
    time: '例如：与玩家正式交往后',
};

export function editRule(parent, original, submit) {
    const box = el('dialog', '', 'ci-panel ci-editor ci-rule-editor');
    const fields = {};
    box.append(
        row(el('h3', tr('自定义雷点')), helpButton('rules')),
        el('p', tr('本地仅匹配字面词。语义复核时会将判断标准、例外、对象和时间一并发送给模型。')),
    );
    for (const [key, title] of Object.entries({
        label: tr('名称 *'),
        category: tr('分类'),
        hints: tr('匹配词或判断标准至少填一项 · 每行一个，最多 20 个'),
        definition: tr('判断标准'),
        exclusions: tr('例外'),
        subject: tr('对象'),
        time: tr('时间范围'),
    })) {
        const input = el(['hints', 'definition', 'exclusions'].includes(key) ? 'textarea' : 'input');
        input.placeholder = tr(examples[key]);
        input.value = key === 'hints' ? (original?.hints.join('\n') ?? '') : (original?.[key] ?? '');
        fields[key] = input;
        const wrapper = el('label', title);
        wrapper.append(input);
        box.append(wrapper);
    }
    box.append(
        row(
            button(
                tr('保存规则'),
                () => {
                    const rule = Object.fromEntries(
                        Object.entries(fields).map(([k, v]) => [k, v.value.trim()]),
                    );
                    rule.category ||= '自定义';
                    rule.id = original?.id ?? 'custom-' + Date.now();
                    rule.hints = rule.hints
                        .split(/\n/)
                        .map((x) => x.trim())
                        .filter(Boolean);
                    if (submit(rule)) box.close();
                },
                'ci-primary',
            ),
            button(tr('取消'), () => box.close()),
        ),
    );
    parent.append(box);
    box.onclose = () => box.remove();
    box.showModal();
}
