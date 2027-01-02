import { definition } from './specialists.js';

// Stable keys are for the built-in catalog only. Copies remain plain portable definitions.
const catalog = {
    history: {
        zh: [
            '感情史',
            '按角色梳理恋爱、单恋、前任与当前关系。',
            '梳理主要角色的感情史，按人、时间、对象列明单恋、正式交往、分手、复合、婚姻及当前状态，注明与玩家还是他人。目标是明确的恋爱经历或恋爱情感，单恋不等于交往。区分互斥路线和同时交往，按当时约定判断背叛。亲属、故人、玩笑、追求者单方面示好不能证明角色有前任；尚未证实也未澄清的具体恋爱传闻必须列为unclear，不可判absent。感情和身体经历不可相互推断。分手发起人、关系次序与排他约定必须有明文依据。优先提取婚姻、离婚、订婚和明确的历任恋情，再列单恋。核对同一对象的时间线，有冲突就标注，不能编造或重复。不要列出不构成恋情的例子；一旦有结果绝不追加absent。',
        ],
        en: [
            'Relationship history',
            'Past partners, crushes and current relationships by character.',
            'Trace the main characters’ romantic histories by person, time and partner. Include one-sided feelings, dating, separation, reconciliation, marriage and current status. Distinguish the player from others. Count established romantic feelings or relationships, but a crush is not dating. Separate alternate routes from simultaneous relationships. Assess betrayal under the agreement at the time. Relatives, old friends, jokes or an admirer do not establish an ex. Unresolved concrete dating rumors must be unclear, never absent. Prioritize marriages, divorces, engagements and previous partners before crushes. Reconcile conflicting dates, avoid duplicates and omit nonrelationships. Never append absent to findings. Never infer physical experience from romance or vice versa. Require explicit evidence for initiators, chronology and exclusivity.',
        ],
    },
    gore: {
        zh: [
            '血腥猎奇',
            '区分受伤、血腥描写与身体异变，说明能否避开。',
            '查找实际流血受创、残酷伤害、遗体恐怖、身体异变等猎奇情节。区分背景提及、镜头外事件与正面描写。实际创伤出血即使简述也计入并标明轻重；正常医疗采血、针眼、轻微瘀青红印或普通擦伤本身不算；无论致因，只有瘀伤、压痕或疼痛一律排除，不确定程度也不得升级。普通争吵、无伤战斗、红色道具、比喻、单纯恐怖气氛或只说死亡不算。',
        ],
        en: [
            'Gore and body horror',
            'Injuries, graphic violence, bodily transformations and avoidable scenes.',
            'Identify bleeding injuries, gruesome harm, corpse horror and disturbing bodily transformations. Distinguish background mentions, off-screen events and direct depictions. Count actual bleeding injuries even if briefly mentioned. Exclude routine blood draws, needle marks, minor bruises and superficial scrapes alone. Pain, pressure marks or bruises alone never qualify regardless of cause. Exclude arguments, injury-free fights, red props, metaphors, atmosphere and bare mentions of death.',
        ],
    },
    crime: {
        zh: [
            '违法犯罪',
            '梳理涉案事件、参与者、受害者和可选路线。',
            '检查设定中的违法犯罪事件，区分实施、未遂、谋划、被害、目击和指控。明确盗窃、诈骗、绑架等行为即使没写罪名也计入。区分虚构法令和现实常识；不作法律定性，不提供作案方法。逐项核对谁给谁、谁索取、谁目击，不推定动机。排除校纪、玩笑、小礼物换保密等一般人际纠纷。职业、守法调查、被澄清的指控、单纯道德争议不算。',
        ],
        en: [
            'Crime and wrongdoing',
            'Incidents, roles, victims and optional routes.',
            'Check criminal conduct in the setting. Separate acts, attempts, plans, victims, witnesses and allegations. Count clear acts like theft, fraud or kidnapping even without legal labels. Distinguish fictional laws from ordinary usage. Avoid legal opinions and procedural details. Verify who offered, demanded, received or witnessed what. Exclude school discipline, jokes and ordinary favors for discretion. Exclude occupations, lawful investigations, disproven accusations and purely moral disputes.',
        ],
    },
    gross: {
        zh: [
            '恶心重口',
            '筛查排泄、呕吐、腐败、寄生等令人不适的内容。',
            '查找排泄物、呕吐物、污物接触、腐败、寄生虫等可能引起生理不适的具体情节。区分单纯提及、实际接触和反复强调。明确具体污染物或事件才算；普通水渍、卫生间、垃圾桶、卫生差、日常生理需求、未实施的提议均不足以命中。环境残渍、唾液、汗液本身或仅接触自己的唾液一律排除。仅有恶心等情绪词、普通如厕、清洁、正常发酵食品或单纯流血不算。',
        ],
        en: [
            'Gross-out content',
            'Waste, vomit, decay, parasites and related discomfort.',
            'Look for scenes involving bodily waste, vomit, contamination, decay, parasites or similar visceral discomfort. Distinguish mentions, contact and repeated focus. Require an identified contaminant or concrete event. Water stains, bathrooms, bins, poor hygiene, ordinary bodily needs and unfulfilled suggestions alone do not count. Exclude incidental residue, saliva and sweat alone. Exclude figurative disgust, routine restroom use, cleaning, normal fermented food and blood alone.',
        ],
    },
};

const legacyOutputs = [
    '首行只写一个标记：[present] 明确存在或必经；[optional] 仅可选分支存在；[unclear] 仅有具体疑点待核；[absent] 所给材料未发现。混合时按上述顺序取首个适用项。下一行起按角色或事件简述依据、影响对象、时间、触发条件、可否规避和描写程度，区分已发生与可能。材料不足时说明缺口。每项附材料编号，不复述刺激性细节，不粘贴原文。',
    'First line must contain just one marker, taking the first applicable: [present] established or unavoidable; [optional] optional branches only; [unclear] concrete unresolved clues only; [absent] not found in supplied material. Then summarize by person or incident with evidence, affected parties, timing, conditions, avoidability and depiction level. Distinguish actual from possible and identify gaps. Cite source IDs for each finding. No graphic details or verbatim quotes.',
];
const common = {
    zh: [
        '只查本专项。结合人物和时间核对否定、传闻与条件。作者禁令、菜单、正则匹配词和禁用的孤立条目本身不算事件。检查正则实际展示剧情和后台任务明确调用的内容；记录已有状态不等于生成事件。区分剧情触发条件与技术可达性。原文明写的条件直接列出，不因未验证运行效果就说条件待核。',
        '逐项给出证据、人物和时间；注明触发条件、可否规避及描写程度。按人或事件合并，省略无关者和反复的未说明，禁止复述刺激性细节。无符合项时只写一项说明排除理由。',
    ],
    en: [
        'Review only this topic. Check negations, rumors and conditions in context. Bans, menu labels, regex patterns and isolated disabled entries alone do not establish events. Check rendered narrative and content explicitly invoked by background tasks. Logging a state does not create it. Report explicit story triggers as written. Unverified runtime reachability does not make a stated trigger uncertain.',
        'Give evidence, people, timing, triggers, avoidability and depiction level. Group by person or event. Skip irrelevant people and repetitive unknowns. Avoid graphic details. If nothing qualifies, give one exclusion reason.',
    ],
};
export function builtins(language = 'zh') {
    const lang = language === 'en' ? 'en' : 'zh';
    const [guidance, output] = common[lang];
    return Object.entries(catalog).map(([id, entry]) => {
        const [name, description, task] = entry[lang];
        return {
            id,
            value: definition({
                name,
                description,
                instruction: task + '\n' + guidance,
                output,
                options: { citations: true },
            }),
        };
    });
}

// Copies with the original output contract retain the spoiler-safe headline.
export function usesEvidence(value) {
    return Object.values(common).some(([, output]) => output === value.output);
}

export function usesVerdict(value) {
    return usesEvidence(value) || legacyOutputs.includes(value.output);
}

// Only an exact, fixed marker may leave the spoiler fold. Never show free model text here.
export function splitVerdict(text) {
    const match = /^\[(present|optional|unclear|absent)\][ \t]*\r?\n([\s\S]+)$/.exec(text);
    if (!match || !match[2].trim() || /^\[(present|optional|unclear|absent)\]/m.test(match[2]))
        return { status: null, text };
    return { status: match[1], text: match[2].trim() };
}
