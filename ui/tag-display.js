import { englishGroups, englishTags } from '../domain/tag-en.js';
import { legacyTag } from '../domain/tags.js';
import { interfaceLocale } from './locale.js';

// These pre-catalog rules do not have a one-to-one tag equivalent.
const legacyNames = new Map(
    Object.entries({
        multiple: 'Multiple relationships',
        substitute: 'Replacement or exploitation',
        coerce: 'Coercion and control',
        agency: 'Decisions made for the player',
        ending: 'Forced separation or ending',
        progression: 'Relationship stages and scores',
        parallel: 'Overlapping relationship clues',
        pressure: 'Threats and manipulation',
        bridge: 'Script commands and writes',
        script: 'Scripts and dynamic calls',
    }),
);

export function groupName(group) {
    return interfaceLocale() === 'en' && Object.hasOwn(englishGroups, group) ? englishGroups[group] : group;
}

// These are display copies. Never write a translated field back into a rule or profile.
export function displayTag(tag) {
    const en = englishTags.get(tag.id);
    if (!en) return tag;
    return interfaceLocale() === 'en'
        ? { ...tag, ...en, group: groupName(tag.group), alternate: tag.name }
        : { ...tag, alternate: en.name };
}

export function ruleLabel(rule) {
    return localizedLabel(rule, interfaceLocale());
}
export function localizedLabel({ id, label }, locale) {
    if (locale !== 'en') return label;
    return englishTags.get(legacyTag(id) ?? id)?.name ?? legacyNames.get(id) ?? label;
}

export function extraLabels({ id, label }) {
    return [label, legacyNames.get(id)];
}
