import { addedHistoryPresets } from './history.js';
import { catalog, createProfile, validateProfile, readSettings } from './profiles.js';
import { shortcuts, applyShortcut, setTag } from './tags.js';
import { readPolicy } from './policy.js';

const contentPresets = [
    ['age-risk', '未成年相关', ['T166', 'T297', 'T298', 'T299', 'T300']],
    [
        'consent-risk',
        '非自愿',
        [
            'T151',
            'T152',
            'T157',
            'T158',
            'T165',
            'T172',
            'T293',
            'T303',
            'T304',
            'T305',
            'T306',
            'T307',
            'T308',
            'T309',
            'T310',
            'T311',
        ],
    ],
    [
        'gore-risk',
        '血腥暴力',
        ['T168', 'T312', 'T313', 'T314', 'T315', 'T316', 'T317', 'T318', 'T319', 'T345'],
    ],
    ['grotesque-risk', '猎奇重口', ['T317', 'T319', 'T324', 'T326', 'T327', 'T328', 'T329']],
    [
        'discomfort-risk',
        '生理不适',
        ['T320', 'T321', 'T322', 'T323', 'T324', 'T325', 'T326', 'T327', 'T328', 'T329'],
    ],
    [
        'crime-risk',
        '违法犯罪',
        ['T156', 'T310', 'T330', 'T331', 'T332', 'T333', 'T334', 'T335', 'T336', 'T337', 'T338'],
    ],
];
// Reserve slots for the new built-ins even in a full legacy library.
const additions = [...contentPresets, ...addedHistoryPresets];
export const maxItems = 100 + additions.length;
const defaults = [
    ['ntr', 'NTR', ['T037', 'T038']],
    ['betrayal', '出轨背叛', ['T041', 'T042', 'T045', 'T046']],
    ['hidden', '隐藏牛线', ['T051', 'T052', 'T053', 'T235']],
    ['history', '感情史丰富', ['T064', 'T065']],
    ['intimacy', '与其他异性有过亲密关系', ['T063']],
    ['partners', '多人关系', ['multiple', 'parallel']],
    ['gift', '送女', ['T056']],
    ['past', '有前任', ['T062']],
    ['substitute', '替身文学', ['T071', 'T072']],
    ['control', '强制剧情', ['T211', 'T212', 'T213']],
    ['angst', '虐心刀子', ['T134', 'T135', 'T140']],
    ['end', '强制结局', ['T139', 'T147']],
    ['affection', '暗改好感', ['T216']],
    ['tasks', '后台操控', ['T219', 'T222', 'T223']],
    ['privacy', '隐私风险', ['T155', 'T229']],
    ...additions,
];
const initial = ['ntr', 'betrayal', 'hidden'];
export const newId = () =>
    'user-' +
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
export const isBuiltin = (id) => defaults.some(([key]) => key === id);
export function original(id) {
    const [, name, rules] = defaults.find(([key]) => key === id);
    const profile = createProfile(name, 4);
    for (const rule of rules) {
        if (rule.startsWith('T')) setTag(profile, rule, 'block');
        else profile.preferences[rule] = { enabled: true, severity: 'block' };
    }
    return { id, description: '', profile, visible: true };
}
export function validEntry(item) {
    if (
        typeof item?.id !== 'string' ||
        !/^[a-zA-Z0-9-]{1,80}$/.test(item.id) ||
        typeof item.visible !== 'boolean' ||
        typeof item.description !== 'string' ||
        item.description.length > 500
    )
        throw Error('方案字段无效');
    return {
        id: item.id,
        description: item.description.trim(),
        profile: validateProfile(item.profile),
        visible: item.visible,
    };
}
export function validateLibrary({ version, items, selected, overrides = {} }) {
    if (version !== 9 || !Array.isArray(items) || items.length > maxItems || !Array.isArray(selected))
        throw Error('方案库无效或超过 ' + maxItems + ' 项');
    const clean = items.map(validEntry);
    const intimacy = clean.find((i) => i.id === 'intimacy');
    if (intimacy?.profile.name === '有亲密经历') intimacy.profile.name = original('intimacy').profile.name;
    const ids = new Set(clean.map((i) => i.id));
    if (
        ids.size !== clean.length ||
        defaults.some(([id]) => !ids.has(id)) ||
        selected.some((id) => !ids.has(id))
    )
        throw Error('方案 ID 无效');
    const policy = readPolicy(overrides);
    for (const key of Object.keys(policy)) if (!Object.hasOwn(overrides, key)) delete policy[key];
    return {
        version,
        items: clean,
        overrides: policy,
        selected: clean.filter((i) => i.visible && selected.includes(i.id)).map((i) => i.id),
    };
}
export function loadLibrary(raw) {
    if (raw?.version === 9 && Array.isArray(raw.items)) {
        const ids = new Set(raw.items.map((item) => item?.id));
        const missing = additions.filter(([id]) => !ids.has(id));
        return validateLibrary({
            ...raw,
            items: [...raw.items, ...missing.map(([id]) => original(id))],
        });
    }
    if (raw?.version != null) return validateLibrary(raw);
    const items = defaults.map(([key]) => original(key));
    if (raw == null) return validateLibrary({ version: 9, items, selected: initial });
    const { profiles, active } = readSettings(raw);
    const plan = shortcuts.find((s) => (s.plan ?? s.key) === raw.playstyle);
    // Preserve the old active combination as one button, never infer an equivalent subset.
    const selected = [plan ? 'legacy-plan' : 'legacy-' + active];
    if (plan) {
        const profile = createProfile('旧版雷点 · ' + (plan.shortName ?? plan.name), 4);
        applyShortcut(profile, plan, catalog);
        items.push({ profile, id: 'legacy-plan', visible: true, description: plan.description });
    }
    profiles.forEach((profile, i) =>
        items.push({
            profile,
            id: 'legacy-' + i,
            visible: selected.includes('legacy-' + i),
            description: '',
        }),
    );
    return validateLibrary({ version: 9, items, selected });
}
export function resetLayout(state) {
    const items = defaults.map(([id]) => ({ ...state.items.find((i) => i.id === id), visible: true }));
    for (const item of state.items) if (!isBuiltin(item.id)) items.push({ ...item, visible: false });
    return { ...state, items, selected: [...initial], overrides: {} };
}
export function place(state, item) {
    const exists = state.items.some((i) => i.id === item.id);
    return validateLibrary({
        ...state,
        items: exists ? state.items.map((i) => (i.id === item.id ? item : i)) : [...state.items, item],
    });
}
export function uniqueName(items, name) {
    const used = new Set(items.map((i) => i.profile.name));
    let label = name.slice(0, 80);
    for (let n = 2; used.has(label); n++) label = name.slice(0, 72) + ' (' + n + ')';
    return label;
}
