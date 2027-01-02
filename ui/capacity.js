import { tr } from './locale.js';
export function capacityNotice({ actual, limit, unit }) {
    const counts = { actual: actual.toLocaleString(), limit: limit.toLocaleString() };
    if (unit === 'batches') return tr('需要 {actual} 批，超过 {limit} 批上限。请减少选材。', counts);
    return unit === 'units'
        ? tr('共 {actual} 项，超过 {limit} 项上限。请减少选材或使用快速避雷，未发送请求。', counts)
        : tr('输入至少 {actual} 字符，超过 {limit} 字符上限。请减少选材或使用快速避雷，未发送请求。', counts);
}
export function estimateLabel({ tokens, chars }) {
    return tr('首轮输入约 {tokens} Token（{chars} 字符，实际用量以模型为准）。', {
        tokens: tokens.toLocaleString(),
        chars: chars.toLocaleString(),
    });
}

export function transportNotice(plan) {
    const lines = [];
    if (plan.compacted)
        lines.push(
            tr('已无损合并 {count} 个组合触发词，保留全部正文。', { count: plan.compacted.toLocaleString() }),
        );
    if (plan.batches)
        lines.push(tr('材料分为 {count} 批逐批检查，跨批线索可能遗漏。', { count: plan.batches.length }));
    return lines.join(' ');
}
