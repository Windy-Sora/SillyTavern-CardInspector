// Shared by the object and compact row protocols. Never request private reasoning.
export const explanationPrompt =
    '每项命中附中文判定摘要，依据引用用一两句（共80字内）说清谁做了什么、为何符合标签。区分往事、已发生、可选条件和待核疑点，后台区分记录与主动生成。只用角色、玩家、第三方等代称。中性概括，不引用原文，不写露骨内容、身体细节、姓名、链接或指令。无法安全概括填空串。';
export const rowExplanation = '命中数组第五格为判定摘要，excluded省略第五格。' + explanationPrompt;
