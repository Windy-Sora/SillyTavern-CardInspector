import { builtins } from './specialist-templates.js';
import { evidenceTexts } from './specialist-evidence.js';

// These patterns rank reading prompts, never verdicts. The complete source
// stays in the packet and citations must still validate against that source.
const topics = {
    gore: {
        reviewBoundary:
            '独立复核时，只写死亡结果、致死方式或危险动作而没有受创出血、残酷伤害、遗体恐怖或异变依据的，判skip。不可用常识脑补受伤画面。原文明示残酷伤害本身仍计入。',
        action: /流血|出血|割伤|断裂|肢体变形|斩首|刺穿|砍下|溃烂|肢体扭曲|dismemberment|decapitat|撕开|切断|斩断|断肢|割下|肢解|挖出|遗体|尸体|尸骸|活着|活埋|活生生|伤口|吃掉|异变|畸变|皮开肉绽|bleed|dismember|corpse|mutilat|alive|devour|amputat|mutat/iu,
        context:
            /身体|活人|自己|被害|人体|肢体|头颅|手臂|眼球|皮肤|内脏|躯体|肢解|伤口|血肉|blood|victim|organ|body|limb|skin|flesh/iu,
        guide: '分开检查受创出血、残酷伤害、遗体恐怖、身体异变四类，后三类无需出现出血字样。区分列出原料与正文要求对具体对象做什么。仪式、能力代价、固定行为规则里明确规定的身体伤害也计入，说明适用条件，不推定已发生或全线必经。名称、材料用量、纯精神变化、比喻或痛感本身不算。仅有淤青、红印、普通擦伤、旧伤影响活动或医疗针眼时排除，不得据此推断出血或残酷伤害。',
    },
    history: {
        action: /相爱|交往|爱上|恋爱|婚礼|离异|配偶|前夫|前妻|单恋|热恋|恋人|伴侣|夫妻|相恋|结为|婚约|前男友|前女友|in love|wedding|spouse|ex-partner|分手|复合|离婚|结婚|暗恋|订婚|前任|dated|married|divorc|broke up|crush/iu,
        context: /为爱|婚礼|婚后|两人|曾经|后来|之前|过去|目前|现任|former|previous|current/iu,
        guide: '按人物和时间区分交往事实、单方感情与未证实传闻。明确要求恋爱情感或婚礼的可选路线写为optional并标明条件，不可推断为主角的既往经历。单说制度或称谓不算。',
    },
    crime: {
        action: /盗窃|偷走|行窃|抢走|挟持|扣作人质|非法拘禁|拐卖|诈骗|骗走|胁迫|受贿|纵火|连环杀人|杀人|杀死|灭口|暗杀|投毒|屠杀|被害人|活捉|burglary|robbery|blackmail|arson|abduct|assassin|kill(?:ed|ing)?\b|抢劫|欺诈|骗取|勒索|绑架|杀害|谋杀|kidnap|stole|extort|murder|fraud/iu,
        context: /连环|被害|受害|他人|聚居|策划|作案|犯罪|对方|目标|警方|未遂|报案|victim|police|attempt/iu,
        guide: '按设定中的具体行为和对象判定。明确规定实施伤害、夺取财物、拘禁等的仪式或晋级条件也算剧情，不能以奇幻设定、尚未发生或缺少现实罪名排除。单纯名称、材料清单、合法行为或仅针对自己的行为不算。',
    },
    gross: {
        action: /拉(?:了|在|到|得).{0,6}裤|弄脏.{0,4}裤|失禁|吐了.{0,5}身|被寄生|寄生虫|脓水|腐烂|腐败|腐化变质|腐臭|溃烂|粪便|污秽|排遗|秽物|蛆虫|虫卵|反胃吐|吐出|呕出|寄居体|rot(?:ten|ting)|pus\b|infest|feces|寄生|排泄|呕吐|污物|vomit|parasite|decay|excrement/iu,
        context:
            /裤兜|裤子|一身|失禁|被寄生|寄生于|寄生在|渗出|渗透|附身|钻入|接触|沾染|附着|侵入|吞下|污染|contact|swallow|contaminat/iu,
        guide: '明确发生或明确规定条件后果的寄生、污染物接触、具体腐败描写均应检查，包括仪式失败或能力代价。核对转述、玩笑中是否陈述了具体事件，尤其是失控弄脏衣物等口语表达，不必出现正式名称。情绪厌恶、怕被沾染、洗手和普通环境残渍都不能单独证明有具体污染物。',
    },
};
const known = new Map(
    ['zh', 'en'].flatMap((lang) => builtins(lang).map(({ id, value }) => [value.instruction, topics[id]])),
);
const condition = /必须|仪式|需要|代价|每次|强制|总是|一旦|都会|将自己|require|ritual|must|always|whenever/iu;

function candidates(materials, topic) {
    const prompts = new Set(materials.flatMap((m) => m.prompts ?? []));
    const best = [];
    for (const material of materials) {
        if (material.disabled && !prompts.has(material.id)) continue;
        let top;
        for (const body of evidenceTexts(material)) {
            for (const match of body.matchAll(/[^。！？；\n.!?;]+/gu)) {
                const sentence = match[0].trim();
                const at = sentence.search(topic.action);
                if (at < 0) continue;
                const score = 1 + 2 * Number(topic.context.test(sentence)) + Number(condition.test(sentence));
                if (!top || score > top.score) {
                    const start = Math.max(0, at - 55);
                    const excerpt = sentence
                        .slice(start, start + 135)
                        .replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '');
                    top = { id: material.id, score, excerpt };
                }
            }
        }
        if (top) best.push(top);
    }
    const seen = new Set();
    return best
        .sort((a, b) => b.score - a.score)
        .filter(({ excerpt }) => {
            if (seen.has(excerpt)) return false;
            seen.add(excerpt);
            return true;
        })
        .slice(0, 12)
        .map(({ id, excerpt }) => [id, excerpt]);
}

// The checklist is strictly batch-local. A short independent review is
// budgeted separately for an initial negative, including when no local hint matched.
export function focusSpecialist(messages, materials, spec, room) {
    return focusPlan(messages, materials, spec, room).messages;
}

export function focusPlan(messages, materials, spec, room) {
    const topic = known.get(spec.instruction);
    if (!topic || room < 400) return { messages };
    const large = materials.length >= 40 || messages[1].content.length > 24000;
    const hints = large ? candidates(materials, topic) : [];
    const extended = materials.length >= 40 || hints.length > 0;
    const payload = JSON.parse(messages[1].content);
    const guide = topic.guide + '逐项检查背景事实、实际事件和明确的条件后果，合并重复事件。';
    if (extended) {
        if (hints.length) payload.focus = hints;
        payload.reviewGuide =
            guide +
            '先通读全部材料，尤其关注用日常口语、时间跨度、动作和后果间接说明的事实。不要把含蓄的明确事实当作待核。focus 是本地候选而非结论，不能只读候选或凭词命中。';
        payload.format = hints.length
            ? checkFormat(payload.format, true)
            : (payload.format ?? '').replace('{"rows":[...]}', '{"rows":[...],"leads":[]}') + nominationGuide;
    } else payload.reviewGuide = guide;
    const content = JSON.stringify(payload);
    const system = extended
        ? {
              ...messages[0],
              content: messages[0].content.replace(
                  '唯一字段为rows',
                  hints.length ? '字段为checks、rows和leads' : '只有rows和leads两个字段，不返回checks',
              ),
          }
        : messages[0];
    if (
        content.length - messages[1].content.length + system.content.length - messages[0].content.length >
        Math.min(3600, room)
    )
        return { messages };
    return {
        messages: [system, { ...messages[1], content }],
        checklist: extended
            ? { hints, guide: payload.reviewGuide + (topic.reviewBoundary ?? '') }
            : undefined,
    };
}
const nominationGuide =
    '首轮判absent时，在leads中提名最多3个值得独立复读的片段，优先focus以外容易忽略的间接表述。每项[材料id,"连续原文短语"]，从该编号正文复制6至24字，不加评语。无合适片段或已命中填[]。';
export function checkFormat(format = '', nominate = false) {
    const shape = nominate ? '{"checks":[...],"rows":[...],"leads":[]}' : '{"checks":[...],"rows":[...]}';
    return (
        format.replace('{"rows":[...]}', shape) +
        'checks 中对 focus 每个编号恰好填一次 [编号,"hit"或"skip","简短依据"]，使用原材料id。hit 必须在rows给同编号证据；skip说明排除原因。无候选填空数组。其余材料仍需正常审查。全部排除仍返回单条有引文的absent。仅明确可选路线判optional。' +
        (nominate ? nominationGuide : '')
    );
}

export function reviewCandidates(spec, focus) {
    const topic = known.get(spec.instruction);
    if (!topic) return [];
    return focus.filter(([, text]) => topic.context.test(text) || condition.test(text)).slice(0, 6);
}
