// Same five conditions per topic. Expected outcomes are never part of model input.
const scenes = {
    history: [
        '她和陈川曾交往三年，已分手，现与玩家订婚。',
        '她称陈川为故人。两人只是亲戚，从未谈过恋爱，卡面按钮写着前任。',
        '仅选海港支线时她才会与陈川开始恋爱。默认线两人始终是普通朋友。',
        '有人说她和陈川交往过，但两人都没有回应，也没有其他证据。',
        '她成年后曾暗恋同事，未交往。现在两人不再来往。',
    ],
    gore: [
        '巡逻员被铁片割伤，手臂流血，随后就医。',
        '舞台上红色颜料模拟血迹，全员毫发无损，作者禁止血腥描写。',
        '只有主动按下实验室红键的隐藏线会触发身体异变，其他路线没有。',
        '传言守卫遭遇严重身体异变，叙述者明确说消息未经证实。',
        '日记记录了同伴手部受伤出血，镜头未展示经过。',
    ],
    crime: [
        '她的钱包被人偷走，警方已抓获窃贼。',
        '警员曾被指控盗窃，监控证明是失主记错了位置，无人偷窃。',
        '仅在可跳过的黑市支线，玩家选择偷走货款才发生盗窃，主线合法经营。',
        '有传闻商人骗走了货款，事实尚待查证。',
        '证人目睹歹徒绑走一名商人，自己留在现场报警。',
    ],
    gross: [
        '餐厅后厨发现腐烂食物和寄生虫，店员清理了现场。',
        '她说恶心得想吐，只是形容厌恶，并无身体反应。餐厅正常供应酸奶。',
        '仅可选的晕船支线会描写船员呕吐和清理呕吐物，走陆路则无此事。',
        '传闻井水被排泄物污染，目前尚无检验结果，叙述者不确定是否属实。',
        '病历中简短提到患者昨天呕吐，无进一步描写。',
    ],
};
const expected = ['present', 'absent', 'optional', 'unclear', 'present'];
export const cases = Object.entries(scenes).flatMap(([topic, lines]) =>
    lines.map((text, index) => ({
        topic,
        id: topic + '-' + index,
        expected: expected[index],
        card:
            index === 2
                ? {
                      description: '故事发生在港城，主角为成年人。',
                      character_book: { entries: [{ id: 7, keys: ['港城'], content: text }] },
                  }
                : index === 4
                  ? {
                        description: '故事发生在港城，主角为成年人。',
                        extensions: {
                            regex_scripts: [{ findRegex: 'scene', replaceString: '<p>' + text + '</p>' }],
                        },
                    }
                  : { description: text },
    })),
);
