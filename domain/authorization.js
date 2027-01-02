import { timelineSignal } from './relationship-context.js';
// Signals select context only. A change of permission is not evidence of betrayal.
import { reachability } from './context.js';

const change =
    /撤销(?:了)?(?:授权|许可|同意|例外)|撤回(?:了)?(?:授权|许可|同意)|收回(?:了)?(?:授权|许可)|(?:授权|许可|例外)(?:已|被|正式|已经|现已|已被)?(?:撤回|撤销|到期|失效)|不再允许|不再同意|未获同意|没有同意|明确拒绝|revoked|withdrew consent|permission expired/i;
const terms = /同意|许可|允许|约定|专一|例外|排他|承诺|授权|续期|拒绝|consent|exclusive|permission/i;
const textOf = (span) => span.fragment.text.slice(span.start, span.end);
export const permissionChange = (text) => change.test(text);
export const timelineGuidance =
    '按事件时间而非段落顺序，在同一分支对齐当事人、伴侣和第三人，不能拼接同名者、不同角色或互斥路线。先确定关系起止、分手与复合，再核对具体行为当时的边界。先分手再恋爱不算背叛，越界后才分手仍算。知情不等于同意，许可限对象、行为和有效期，撤销或到期后须重新授权，事后许可或撤销均不追溯。区分撤销条款与实际撤销。出轨须有关系存续时越界的事实，插足须有实际介入，单方追求、拒绝和多人互动不够。命中首引事件，尽量补引关系与授权依据。';

const multi = new Set(['multiple', 'parallel', 'T045']);
const guards = new Set(['breach', 'third', 'T037', 'T038', 'T039', 'T040', 'T043', 'T044']);
const relationship =
    /唯一|只与|只跟|只和|恋人|伴侣|恋爱|相恋|婚约|订婚|婚姻|丈夫|妻子|后宫|圈外|partner|married|engaged/i;
const same = (a, b) => a.ref === b.ref && a.start === b.start;
const certain = (h) => ['confirmed', 'forced'].includes(h.state);

// Only unexempted findings qualify. Neither world settings nor positive preferences
// are relationship evidence. Validate citations rather than inferring a violation here.
export function relationshipReview(packet, findings, rules) {
    const checks = rules.filter((r) => !r.positive && guards.has(r.id));
    if (!checks.length || findings.some((h) => guards.has(h.rule.id) && certain(h))) return;
    const hit = findings.find((h) => multi.has(h.rule.id) && h.state === 'confirmed' && !h.fragment.format);
    if (!hit) return;
    const changes = [],
        transitions = [],
        agreements = [],
        background = [];
    let anchor;
    for (const [id, { span, source }] of packet.spans) {
        if (same(span, hit)) anchor = id;
        if (source.field !== 'content' && source.kind !== 'card') continue;
        if (reachability(source) === 'inactive') continue;
        const text = textOf(span);
        if (permissionChange(text)) changes.push(id);
        else if (timelineSignal(text)) transitions.push(id);
        else if (terms.test(text)) agreements.push(id);
        else if (source.field === 'description' || relationship.test(text)) background.push(id);
    }
    if (!anchor) return;
    const instruction =
        '独立复核段号' +
        anchor +
        '的事件。区分玩家共识后宫、获准多线与圈外越界；全女背景、同性关系、多位伴侣本身均不证明背叛。只核对所列规则。无越界证据返回空hits。命中时首引该事件，再引同一关系的排他约定或边界依据。' +
        (changes.length ? '涉及许可变动还须引用变动段号，按行为时的有效许可判断。' : '');
    return {
        hit,
        rules: checks,
        instruction,
        refs: [...changes, ...transitions, ...agreements, ...background],
        changes,
    };
}

export function relationshipAdditions(plan, packet, checked) {
    const evidence = plan.changes.length ? plan.changes : plan.refs;
    const context = evidence.map((id) => packet.spans.get(id)?.span).filter(Boolean);
    return (checked?.findings ?? []).filter(
        (h) =>
            same(h, plan.hit) &&
            h.support.some(
                (s) =>
                    context.some((c) => same(s, c)) &&
                    (plan.changes.length || !same(s, plan.hit) || terms.test(textOf(s))),
            ),
    );
}
