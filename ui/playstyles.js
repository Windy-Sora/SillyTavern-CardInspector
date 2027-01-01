import { catalog, createProfile, readSettings, validateProfile } from '../domain/profiles.js';
import { shortcuts, applyShortcut } from '../domain/tags.js';

export const keyOf = (plan) => plan.plan ?? plan.key;
const byKey = new Map(shortcuts.map((plan) => [keyOf(plan), plan]));

// Before M8 every active profile was editable. Never infer a preset from matching tags.
export function loadSelection(raw) {
    const settings = readSettings(raw);
    const key = raw == null ? 'exclusive' : raw.playstyle;
    return { ...settings, playstyle: byKey.has(key) ? key : 'custom' };
}
export function currentProfile(state) {
    const plan = byKey.get(state.playstyle);
    return plan ? template(plan) : state.profiles[state.active];
}
function template(plan) {
    const p = createProfile(plan.name, 4);
    applyShortcut(p, plan, catalog);
    return validateProfile(p);
}
// Only replace built-in choices in the draft. Keep authored rules, thresholds and strictness.
export function copyChoices(draft, plan) {
    const { preferences, tags, allowances } = template(plan);
    Object.assign(draft.preferences, preferences);
    Object.assign(draft, { tags, allowances });
}
