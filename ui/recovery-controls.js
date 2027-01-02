import { button } from './dom.js';
export function recoveryButtons(pending, run, t) {
    if (pending?.guidePending) return [button(t('单独生成玩法解析'), () => run('insights'), 'ci-primary')];
    const controls = [button(t('继续深度审查'), () => run(), 'ci-primary')];
    if (pending?.pendingReviews)
        controls.push(button(t('仅复核剩余疑点 · ') + pending.pendingReviews, () => run('review')));
    return controls;
}
