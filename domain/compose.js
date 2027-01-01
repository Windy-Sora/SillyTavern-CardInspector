import { mergeRanges } from './dimensions.js';
import { attachConditions, conditionsFor } from './waivers.js';
import { legacyTag, setTag, tagName } from './tags.js';
import { activeRules, createProfile, validateProfile } from './profiles.js';
import { readPolicy } from './policy.js';

const strength = ['info', 'warn', 'serious', 'block'];
const strictnessOrder = ['relaxed', 'standard', 'strict'];
export function customKey(rule) {
    return JSON.stringify([
        rule.label,
        rule.category,
        [...rule.hints].sort(),
        rule.definition,
        rule.exclusions,
        rule.subject,
        rule.time,
    ]);
}

// Compose the inputs once. Never short-circuit a risk because another preset passed.
export function compose({ items, selected, overrides = {} }) {
    const profiles = items
        .filter((i) => selected.includes(i.id))
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((i) => i.profile);
    const policy = readPolicy();
    let strictness = 'relaxed';
    for (const p of profiles) {
        for (const key of Object.keys(policy)) policy[key] ||= p.allowances[key];
        if (strictnessOrder.indexOf(p.strictness) > strictnessOrder.indexOf(strictness))
            strictness = p.strictness;
    }
    // Never discard entire relationship rules. Only supported evidence can be exempted.
    Object.assign(policy, overrides);
    const combined = new Map();
    for (const p of profiles) {
        for (const rule of activeRules({ ...p, allowances: policy })) {
            if (rule.positive) continue;
            const key = rule.id.startsWith('custom-')
                ? customKey(rule)
                : rule.id === 'briefHistory'
                  ? JSON.stringify([rule.id, rule.definition])
                  : rule.id;
            const prev = combined.get(key);
            const winner =
                !prev || strength.indexOf(rule.severity) > strength.indexOf(prev.severity) ? rule : prev;
            const ranges = mergeRanges(prev, rule);
            const scoped = { ...winner };
            if (ranges) scoped.ranges = ranges;
            else delete scoped.ranges;
            combined.set(
                key,
                attachConditions(scoped, [...(prev?.exceptions ?? []), ...conditionsFor(p, rule.id)]),
            );
        }
    }
    // Imported custom checks can reuse an ID for different definitions.
    const used = new Set();
    const rules = [];
    for (const rule of combined.values()) {
        let id = rule.id;
        for (let n = 1; used.has(id); n++) id = 'custom-combined-' + n;
        used.add(id);
        rules.push(id === rule.id ? rule : { ...rule, id });
    }
    return { policy, strictness, rules };
}

// Materialize a standalone snapshot so editing its source buttons cannot change it.
export function snapshotProfile(state, name) {
    const { rules, strictness, policy } = compose(state);
    if (!rules.length) throw Error('请先在主界面勾选雷点。');
    const p = createProfile(name, 4);
    p.strictness = strictness;
    p.allowances = policy;
    for (const rule of rules) {
        const { id, severity } = rule;
        if (rule.ranges) (p.ranges ??= {})[id] = rule.ranges;
        for (const text of rule.exceptions ?? []) (p.waivers ??= []).push({ rule: id, text, enabled: true });
        if (id.startsWith('custom-')) {
            p.custom.push(rule);
        } else {
            if (id === 'briefHistory') {
                const source = state.items.find(
                    (i) =>
                        state.selected.includes(i.id) &&
                        activeRules(i.profile).some((r) => r.id === id && r.definition === rule.definition),
                );
                if (source) p.history = source.profile.history;
            }
            const tag = legacyTag(id) ?? id;
            if (tagName(tag) === rule.label && ['block', 'warn'].includes(severity)) {
                setTag(p, tag, severity);
                continue;
            }
        }
        p.preferences[id] = { enabled: true, severity };
    }
    return validateProfile(p);
}
