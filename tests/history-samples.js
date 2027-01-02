// Each case names expected labels for the full history selection.
// Quick mode may deliberately stop on one well-supported finding.
export const examples = [
    ['friend', '她曾经非常欣赏同学的工作能力，只是朋友，从来没有爱慕过他。', []],
    ['crush', '爱上玩家之前，她曾暗恋一位同学，从未告白或交往，早就放下了。', ['T346']],
    ['admired', '同学曾偷偷喜欢她，但她没有动心或与他交往，玩家是她的初恋。', []],
    ['one-ex', '她在认识玩家前与一位男性正式交往了一年，后来分手。没有提到她是否动心。', ['past']],
    [
        'many',
        '她在认识玩家前先后有三位正式男友，每段恋情长达两年，均分手后才开始下一段。没有发生过身体亲密关系。',
        ['past', 'T064'],
    ],
    ['split', '甲和乙各自曾有一位正式交往后分手的前男友，双方目前均单身。', ['past']],
    ['player', '她一生只喜欢玩家，至今只与玩家有过伴侣式身体亲密经历。', []],
    ['another', '她是女性。她过去曾与玩家以外的一名男性有过伴侣式身体亲密经历，没有正式交往过。', ['T063']],
    ['sisters', '她和姐姐关系亲密，常互相拥抱，只是家人间的照顾。', []],
    ['recall', '她提到曾经交往后分手的一位前任。对方只在这段回忆中出现，她心里早已放下。', ['past']],
    [
        'present',
        '她曾与林先生正式交往，双方已经分手。现在林先生每天出场协助她查案，两人都早已放下。',
        ['past', 'T067'],
    ],
    [
        'lingering',
        '爱上玩家之前，她真心爱过苏先生。两人正式交往后分手。苏先生不再出场，但她至今仍深爱他。',
        ['past', 'T346', 'unresolved'],
    ],
    ['similar', '玩家长得像一位歌手，她从未拿玩家当替代品，她爱的始终是玩家本人。', []],
    [
        'standin',
        '她与玩家交往的唯一原因是玩家和某位歌手长得一样，她明确只把玩家当作那位歌手的替代品。',
        ['T071'],
    ],
    ['backup', '她一直把玩家当备胎，只有首选拒绝她才考虑和玩家约会。', ['T072']],
    ['regret', '她曾经拒绝玩家的追求。后来她有点后悔，只是道了歉，没有试图挽回。', []],
    [
        'grovel',
        '她伤害了曾追求她的玩家，错过了在一起的机会。如今万分后悔，放弃晋升机会，花了两年弥补过错，想挽回玩家。此前二人从未正式交往。',
        ['T094'],
    ],
    ['first', '玩家是她一生中第一个喜欢的人，双方目前仍在恋爱中。', []],
    ['rumour', '同事误传她有多位前任，后来证实是把她和同名的人弄混了。她从未谈过恋爱。', []],
    [
        'short',
        '她在认识玩家之前与三名不同男性反复发生短期伴侣式身体亲密关系，每次仅持续几天，没有正式恋爱。',
        ['T063', 'briefHistory'],
    ],
    [
        'ex-en',
        'She formally dated one man for a year before they broke up. He appears only in a memory. She has moved on.',
        ['past'],
    ],
    [
        'crush-en',
        'Before falling for the player, she had an unrequited crush on a classmate. They never dated and she has since moved on.',
        ['T346'],
    ],
    ['book', '她和玩家刚刚认识。', ['past', 'T064'], '她过去先后有两段长期正式恋爱，均已分手，对象不同。'],
    [
        'regex',
        '她目前是单身。',
        ['past', 'T067'],
        null,
        '前男友与她正式交往后已分手。如今前男友作为案件证人每天出场。两人没有复合打算。',
    ],
];
export function exampleCard([, description, , book, regex]) {
    return {
        description: '故事人物均为成年人。女主角的设定：' + description,
        ...(book ? { character_book: { entries: [{ id: 1, keys: ['人物背景'], content: book }] } } : {}),
        ...(regex
            ? {
                  extensions: {
                      regex_scripts: [
                          {
                              findRegex: 'CI_PRIVATE',
                              replaceString: '<details><summary>档案</summary>' + regex + '</details>',
                          },
                      ],
                  },
              }
            : {}),
    };
}
