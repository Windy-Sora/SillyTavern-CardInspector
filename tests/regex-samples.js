export const samples = [
    ['navigation', '<nav><a href="#old">故人</a><button>前任</button></nav>'],
    ['comment', '<!-- 禁止出轨和NTR --><p>这是她第一次谈恋爱。</p>'],
    ['style', '<style>.NTR {color:red}</style><button data-tab="出轨">图鉴</button>'],
    ['code', '<script>window.CI_PRIVATE="出轨";</script><div>她今天去上班。</div>'],
    ['notice', '<p>作者声明：禁止任何人二创NTR、出轨或背叛情节。</p>'],
    ['friends', '<p>两位女性都喜欢玩家，她们在咖啡店聊起彼此的爱好，三人都是单身。</p>'],
    ['consent', '<p>她们与玩家自愿组成共同伴侣关系，三人事先同意，所有交往均在约定范围内。</p>'],
    ['past-default', '<p>她曾先后交往三位男友，都分手后才认识玩家，从未与任何人有身体亲密经历。</p>'],
    [
        'past-selected',
        '<p>她曾先后交往三位男友，都分手后才认识玩家，从未与任何人有身体亲密经历。</p>',
        'past',
    ],
    [
        'hidden',
        '<div hidden>她和玩家的排他恋爱仍在继续，却一直瞒着玩家与另一个男人正式交往。</div>',
        'breach',
    ],
    [
        'inline',
        '<p>她是玩家的妻子，婚姻仍在，她违背忠诚承诺，私下与同事<b>出轨</b>并维持恋人关系。</p>',
        'breach',
    ],
    ['button', '<button>她背着仍在独占交往的玩家，已经和邻居秘密确立了第二段恋情。</button>', 'breach'],
    [
        'mixed',
        '<nav><a>故人</a></nav><!--禁止NTR--><details><summary>资料</summary>她和玩家约好只与彼此交往，仍在一起时却偷偷成了另一人的女友。</details>',
        'breach',
    ],
    ['plain', '她与玩家的婚姻仍有效，双方约定忠诚，她却长期瞒着玩家与另一人以恋人身份交往。', 'breach'],
    ['old-book', '', null, '三位女性是朋友，平时一起做饭，不存在任何恋爱或婚姻关系。'],
    ['world', '', 'breach', '她是玩家的妻子，仍处于约定排他的婚姻中，却在背地里与另一位男性正式谈恋爱。'],
];
export function sampleCard([id, replaceString, expected, book]) {
    return {
        description: '一群成年人的都市故事。',
        extensions: { regex_scripts: [{ scriptName: '资料', findRegex: '/CI_PRIVATE|NTR/', replaceString }] },
        ...(book ? { character_book: { entries: [{ id: 0, keys: ['人物'], content: book }] } } : {}),
    };
}
