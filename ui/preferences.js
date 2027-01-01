import { el, button, row } from './dom.js';

export function editRule(parent, original, submit) {
    const box = el('dialog', '', 'ci-panel ci-editor');
    const fields = {};
    box.append(
        el('h3', '自定义雷点'),
        el('p', '本地仅匹配字面词。语义复核时会将判断标准、例外、对象和时间一并发送给模型。'),
    );
    for (const [key, title] of Object.entries({
        label: '名称 *',
        category: '分类 *',
        hints: '匹配词或判断标准至少填一项 · 每行一个，最多 20 个',
        definition: '判断标准',
        exclusions: '例外',
        subject: '对象',
        time: '时间范围',
    })) {
        const input = el(['hints', 'definition', 'exclusions'].includes(key) ? 'textarea' : 'input');
        input.value =
            key === 'hints'
                ? (original?.hints.join('\n') ?? '')
                : (original?.[key] ?? (key === 'category' ? '自定义' : ''));
        fields[key] = input;
        const wrapper = el('label', title);
        wrapper.append(input);
        box.append(wrapper);
    }
    box.append(
        row(
            button(
                '保存规则',
                () => {
                    const rule = Object.fromEntries(
                        Object.entries(fields).map(([k, v]) => [k, v.value.trim()]),
                    );
                    rule.id = original?.id ?? 'custom-' + Date.now();
                    rule.hints = rule.hints
                        .split(/\n/)
                        .map((x) => x.trim())
                        .filter(Boolean);
                    if (submit(rule)) box.close();
                },
                'ci-primary',
            ),
            button('取消', () => box.close()),
        ),
    );
    parent.append(box);
    box.onclose = () => box.remove();
    box.showModal();
}
