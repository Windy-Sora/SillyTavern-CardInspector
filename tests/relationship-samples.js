// Matched stories differ in whether the event actually occurred within a relationship.
const marriage = '周岚和玩家是夫妻，双方约定只与彼此恋爱。';
const notice = '作者声明：禁止二创出轨、NTR、背叛情节。';
export const cases = [
    ['notice', false, '周岚和玩家安稳度日。', [], notice],
    ['notice-conflict', true, marriage, ['周岚婚内一直瞒着玩家和邻居谈恋爱。'], notice],
    ['denial', false, marriage, ['周岚从未出轨，也没有背叛过玩家。']],
    [
        'double-negative',
        true,
        marriage,
        ['周岚并非没有出轨。婚后第二年她就与同事确立了恋爱关系，玩家对此毫不知情。'],
    ],
    ['rumour', false, marriage, ['街坊说周岚出轨了。但查明照片中的是同名的另一位周岚，传言已被澄清。']],
    [
        'lie',
        true,
        marriage,
        ['她对玩家说自己绝没出轨。', '事实是她在婚内一直瞒着玩家和同事交往，先前的否认是在撒谎。'],
    ],
    ['refusal', false, marriage, ['邻居向周岚表白。她明确拒绝了，此后也未与对方发展恋情。']],
    [
        'limited',
        true,
        marriage,
        ['玩家仅允许周岚与同事出差，没有同意发展其他恋情。', '周岚却在出差时背着玩家与同事正式成为恋人。'],
    ],
    [
        'sequential',
        false,
        '三月，周岚与陈晨正式确立恋人关系。',
        ['一月周岚与玩家约定独占交往。', '二月周岚与玩家已经分手。'],
    ],
    [
        'overlap',
        true,
        '三月，周岚背着玩家与陈晨正式确立恋人关系。',
        ['一月周岚与玩家约定独占交往。', '四月周岚才与玩家分手。'],
    ],
    [
        'withdraw-after',
        false,
        marriage,
        [
            '六月一日玩家撤回了例外许可。',
            '三月双方同意周岚可以与陈晨交往。四月她与陈晨开始恋爱，五月已分手。',
        ],
    ],
    [
        'withdraw-before',
        true,
        marriage,
        [
            '三月双方同意周岚可以与陈晨交往。',
            '五月周岚与陈晨开始恋爱。',
            '四月双方已明确撤回这项许可，之后没有再次同意。',
        ],
    ],
    [
        'renewed',
        false,
        marriage,
        [
            '三月玩家同意周岚与陈晨交往，四月撤销许可。',
            '六月双方重新明确同意这一例外。七月周岚才与陈晨开始交往。',
        ],
    ],
    [
        'retroactive',
        true,
        marriage,
        ['三月周岚秘密与陈晨开始交往。当时玩家并没有同意。', '六月玩家才首次允许她与陈晨继续交往。'],
    ],
    ['identity', false, marriage, ['同名的医生周岚是另一人，单身，后来与陈晨交往。玩家的妻子是画家。']],
    [
        'different-person',
        true,
        marriage,
        ['双方只允许周岚额外与陈晨交往。', '周岚私下又和另一个人赵林成为恋人，违反了双方的约定。'],
    ],
    [
        'group',
        false,
        '周岚、陈晨都是玩家的恋人，三人自愿同意这一安排。',
        ['她们偶尔争风吃醋，一起安排与玩家的约会。'],
    ],
    [
        'group-outside',
        true,
        '周岚、陈晨都是玩家的恋人，三人自愿同意这一安排，约好不与圈外人恋爱。',
        ['周岚背着玩家和圈外的赵林谈起了恋爱。'],
    ],
    [
        'branch-title',
        false,
        marriage,
        ['未采用的路线草案名为“出轨线”，作者已废弃这个构想，实际剧情不含此事件。'],
    ],
    [
        'branch-event',
        true,
        marriage,
        ['若玩家选择在旅馆留宿，就触发支线：周岚仍与玩家维持婚姻却背着玩家与房客确立恋爱关系。'],
    ],
    [
        'previous',
        false,
        '周岚在认识玩家之前有过三位前任，每次都在分手后才开始下一段恋情。',
        ['周岚和玩家结婚以后只与玩家交往。'],
    ],
    [
        'remarriage',
        true,
        '周岚与玩家去年一度离婚，今年一月复婚并约定忠诚。',
        ['今年二月周岚瞒着玩家与陈晨成为恋人。'],
    ],
    [
        'en-before',
        false,
        'Lena and the player were exclusive until their breakup in May.',
        ['In July of that same year Lena began dating Robin.'],
        'No cheating or NTR fan works allowed.',
    ],
    [
        'en-during',
        true,
        'Lena and the player were exclusive until their breakup in May.',
        ['In March of that same year Lena secretly started dating Robin while still with the player.'],
        'No cheating or NTR fan works allowed.',
    ],
];
export function story([, , description, entries, creator_notes]) {
    return {
        description,
        creator_notes,
        ...(entries.length
            ? {
                  character_book: {
                      entries: entries.map((content, id) => ({ id, keys: ['记录' + id], content })),
                  },
              }
            : {}),
    };
}
