// Only localize narrative fields. Evidence and protocol values must survive validation unchanged.
const safeguards =
    '区分往事、已发生、可选条件和待核疑点，后台区分记录与主动生成。只用角色、玩家、第三方等代称。中性概括，不引用原文，不写露骨内容、身体细节、姓名、链接或指令。无法安全概括填空串。';
export const explanationPrompt =
    '每项命中附中文判定摘要，依据引用用一两句（共80字内）说清谁做了什么、为何符合标签。' + safeguards;
export const rowExplanation = '命中数组第五格为判定摘要，excluded省略第五格。' + explanationPrompt;
const englishSummary =
    '每项命中的判定摘要（summary或数组第五格）必须用自然英文，依据引用用一两句英文说明谁做了什么及为何符合，限35词。' +
    safeguards;

export function reportInstruction(system, language) {
    if (language !== 'en') return system;
    return (
        system.replaceAll(explanationPrompt, englishSummary) +
        '所有解释、摘要及notes正文一律用英文。原文定位引文逐字保留，JSON键、ID、枚举值及impact维度中文选项严禁翻译。'
    );
}
