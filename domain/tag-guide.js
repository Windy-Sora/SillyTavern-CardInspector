import { tags, legacyTag } from './tags.js';

// Editorial links, not equivalences. Each row links a few concepts worth comparing.
// Numbers are stable T identifiers, never positions in the translated list.
const clusters = [
    [37, 38, 41, 42, 51],
    [37, 39, 40, 49, 50],
    [38, 39, 40, 54],
    [42, 43, 44, 47],
    [41, 48, 248, 49],
    [45, 46, 42, 25],
    [51, 52, 53, 234, 235],
    [54, 55, 42],
    [56, 57, 58, 60],
    [59, 33, 25, 37],
    [62, 346, 64, 63, 67],
    [67, 68, 69, 70],
    [64, 65, 66, 123],
    [68, 245, 79, 69],
    [71, 70, 72, 73],
    [19, 20, 21, 22, 122],
    [23, 24, 25, 27, 28],
    [23, 26, 36, 34],
    [24, 236, 237, 146],
    [28, 29, 30, 31, 32],
    [33, 34, 35, 45],
    [15, 12, 13, 16],
    [11, 12, 14, 259],
    [1, 2, 3, 4, 5],
    [6, 7, 8, 9, 10],
    [17, 18, 257, 264],
    [61, 74, 75, 281],
    [76, 77, 78, 292],
    [80, 81, 83, 93],
    [82, 83, 84, 132],
    [85, 86, 247, 346],
    [87, 88, 89, 90],
    [91, 92, 291, 93],
    [94, 95, 79, 251],
    [96, 97, 126, 138],
    [98, 99, 101, 240],
    [100, 175, 283],
    [102, 103, 301],
    [104, 201, 182],
    [105, 187, 185],
    [106, 110, 115, 116],
    [107, 117, 118, 119, 280],
    [108, 111, 97],
    [109, 110, 249],
    [112, 127, 288],
    [113, 114, 116],
    [120, 121, 122, 123],
    [124, 125, 126],
    [128, 129, 130, 132],
    [131, 130, 215],
    [133, 134, 135, 238, 239],
    [136, 137, 149, 266],
    [139, 140, 143, 263],
    [141, 159, 272],
    [142, 143, 144, 145, 146],
    [147, 146, 253, 254],
    [148, 149, 217, 53],
    [150, 138, 96],
    [151, 152, 157, 304],
    [153, 154, 155, 229],
    [156, 160, 165, 309],
    [158, 159, 160, 307],
    [161, 162, 163, 164],
    [166, 297, 298, 299, 300],
    [167, 152, 303],
    [168, 169, 312, 319],
    [170, 339, 340],
    [171, 284, 285, 286, 332],
    [172, 293, 165],
    [173, 174, 175, 176, 177],
    [178, 179, 180, 181],
    [182, 183, 184, 186],
    [185, 186, 187, 188],
    [188, 189, 193],
    [190, 191, 192, 195],
    [194, 266, 149],
    [196, 197, 129],
    [198, 199, 200, 201],
    [202, 203, 126],
    [204, 205, 206, 207],
    [208, 209, 260],
    [210, 241, 242, 243, 244],
    [211, 212, 213, 269],
    [214, 215, 216, 256],
    [217, 218, 219, 148],
    [219, 220, 221, 222],
    [223, 224, 225, 222],
    [226, 227, 230, 233],
    [228, 229, 155, 231],
    [231, 232, 233],
    [246, 46, 241],
    [248, 29, 31, 252],
    [249, 250, 251],
    [253, 254, 255, 256],
    [257, 258, 259, 260],
    [261, 262, 143, 146],
    [263, 264, 265, 145],
    [267, 268, 269, 270, 271],
    [273, 274, 278],
    [275, 287, 163],
    [276, 277, 278, 279],
    [281, 282, 73],
    [289, 290, 296],
    [292, 293, 294, 295],
    [301, 302, 165, 101],
    [303, 304, 305, 308],
    [306, 307, 305, 158],
    [309, 310, 311, 336],
    [312, 313, 314, 315],
    [316, 317, 326],
    [318, 168, 315],
    [319, 327, 329, 313],
    [320, 321, 322, 323],
    [324, 325, 328, 319],
    [330, 331, 333, 335],
    [332, 333, 336],
    [334, 335, 336, 156],
    [337, 338, 333],
    [341, 342, 343, 169],
    [344, 345, 165, 315],
];
const idOf = (n) => 'T' + String(n).padStart(3, '0');
const index = new Map(tags.map((t) => [t.id, t]));
const links = new Map();
for (const cluster of clusters) {
    for (const id of cluster.map(idOf)) {
        const related = links.get(id) ?? new Set();
        for (const n of cluster) if (idOf(n) !== id) related.add(idOf(n));
        links.set(id, related);
    }
}

// Concrete contrasts supplement the catalog without changing prompt text.
const examples = new Map([
    [
        37,
        [
            '交往期间，伴侣背着玩家和第三者确立恋爱关系。',
            '同学追求玩家的伴侣，但被明确拒绝。',
            'A partner secretly starts dating someone else.',
            'A classmate makes an advance and is turned down.',
        ],
    ],
    [
        42,
        [
            '两人约好彼此专一，其中一人却又开始一段恋情。',
            '结束上一段关系后才开始新恋情。',
            'One partner breaks their agreement to be exclusive.',
            'A new relationship starts after a breakup.',
        ],
    ],
    [
        41,
        [
            '明知对方已有伴侣，仍介入并开始秘密交往。',
            '两个人同时追求一位单身角色。',
            'Someone knowingly enters a secret relationship with a partnered character.',
            'Two people pursue the same single character.',
        ],
    ],
    [
        62,
        [
            '角色提到曾和同事交往，去年分手。',
            '曾暗恋同学，但两人没有交往。',
            'The character dated a coworker and broke up last year.',
            'An old crush never led to dating.',
        ],
    ],
    [
        346,
        [
            '遇到玩家前，角色曾经单恋过别人。',
            '曾被人追求，但没有动心。',
            'The character had a crush before meeting the player.',
            'Someone pursued the character without reciprocation.',
        ],
    ],
    [
        64,
        [
            '角色明确提到三段不同的恋情。',
            '不同章节反复回忆同一位前任。',
            'The story describes three separate relationships.',
            'Several chapters recall the same ex.',
        ],
    ],
    [
        25,
        [
            '几位伴侣事先知情，同意维持这段多人关系。',
            '几条攻略线互斥，每条线只能选一人。',
            'Everyone agrees to share a relationship with the player.',
            'Each route allows only one partner.',
        ],
    ],
    [
        15,
        [
            '故事设定除玩家外，世界中的居民都是女性。',
            '当前场景只有女性，故事没有限定整个世界。',
            'The setting specifies that all residents except the player are women.',
            'One scene has only women, without a world-wide restriction.',
        ],
    ],
    [
        19,
        [
            '两人彼此信任，经历误会后仍专一相待。',
            '仅写了单一攻略对象，没有说明感情走向。',
            'Two partners remain devoted through a misunderstanding.',
            'A sole romance option tells us nothing about devotion.',
        ],
    ],
    [
        51,
        [
            '进入隐藏支线后，伴侣会违背双方的约定。',
            '选项名看似危险，实际剧情里双方澄清了误会。',
            'A hidden route leads to a broken relationship agreement.',
            'A troubling choice leads only to clearing up a misunderstanding.',
        ],
    ],
]);
export function guideTag(key) {
    return index.get(legacyTag(key) ?? key);
}
export function relatedTags(id) {
    return [...(links.get(id) ?? [])].map((key) => index.get(key));
}
export function guideExample(id, locale) {
    const values = examples.get(Number(id.slice(1)));
    if (!values || !index.has(id)) return null;
    const start = locale === 'en' ? 2 : 0;
    return { yes: values[start], no: values[start + 1] };
}
