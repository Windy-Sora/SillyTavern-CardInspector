import { projection, assess } from '../domain/assessment.js';
import { planReview, reviewer } from './review.js';
import { reconcile } from '../domain/semantic.js';

// Approved route and response cache live only as long as this panel.
export function inspection() {
    let approved, review;
    return async function inspect(report, rules, resolve, confirm, signal, progress) {
        const input = projection(report);
        const incomplete = (reason) =>
            assess({ ...input, hits: reconcile(input.hits, []), gaps: [...input.gaps, reason] });
        let route, plan;
        try {
            route = await resolve();
            signal.throwIfAborted();
            plan = planReview(input, rules, { model: route.model, requests: 12, chars: 400000 });
        } catch (e) {
            signal.throwIfAborted();
            return incomplete(e.message);
        }
        if (!plan.batches.length) return incomplete('没有可提交文本或超出预算');
        if (approved !== route.identity) {
            if (!(await confirm(route.title, plan))) return;
            signal.throwIfAborted();
            approved = route.identity;
            review = reviewer(route.client);
        }
        signal.throwIfAborted();
        progress(0, plan.batches.length);
        return assess(await review(plan, signal, progress));
    };
}
