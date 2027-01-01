import { readRanges } from './dimensions.js';
import { readWaivers } from './waivers.js';
import { levels as strictnessLevels } from './rating.js';
import { compileTags, readTags, tags } from './tags.js';
import { enabled, readPolicy } from './policy.js';
export const levels = { block: '绝对雷点', serious: '严重', warn: '一般', info: '参考' };
export const templates = ['普通纯爱', '严格纯爱', '仅 NTR', '技术检查', '空白'];
export const catalog = [
    ['breach', '关系', '违背排他承诺', '出轨|偷情|背叛|劈腿|不忠|婚外情|NTR|寝取|cheating|infidelity'],
    ['third', '关系', '第三者介入', '第三者|绿帽|横刀夺爱|挖墙脚|夺走芳心|牛头人|cuckold'],
    ['multiple', '关系', '多线关系', '脚踏两条船|开放式关系|多重伴侣|同时交往|海王|后宫'],
    ['past', '经历', '既往恋情', '初恋|前任|前男友|前女友|前夫|前妻|旧情人'],
    ['unresolved', '经历', '旧情未了', '旧情复燃|白月光|余情未了|念念不忘|藕断丝连'],
    ['substitute', '人格', '替身与利用', '替身|备胎|工具人|利用感情|玩弄感情'],
    ['coerce', '自主权', '强迫与控制', '胁迫|强迫|威胁|控制欲|囚禁|精神控制'],
    ['agency', '自主权', '代替玩家决定', '代替玩家|替用户决定|强制玩家|不可拒绝|无法拒绝'],
    ['ending', '剧情', '强制分离或结局', '强制分手|必定分手|注定分离|强制结局|坏结局|bad ending'],
    ['branch', '隐藏机制', '隐藏事件与数值变化', '隐藏事件|隐藏路线|堕落值|背叛值|好感度下降|黑化值'],
    ['secrecy', '关系', '关系隐瞒与欺骗', '隐瞒|欺骗|背着伴侣|瞒着|秘密交往|暗中交往|私会'],
    ['privacy', '自主权', '隐私与影像风险', '偷拍|偷录|未经同意拍摄|泄露隐私|散布照片|偷拍视频|监视'],
    ['progression', '隐藏机制', '关系阶段与数值推进', '堕落|劣化|好感度|阶段解锁|关系阶段|越界|不可逆'],
    ['briefHistory', '经历', '频繁短期亲密经历', '短期性关系|短期亲密关系|一夜情'],
    ['femaleWorld', '背景', '全女世界背景', '全女世界|全女社会|全女性世界|全为成年女性'],
    ['parallel', '关系', '多线与多角关系线索', '多线|多角|多段关系|多名伴侣|开放关系|其他男人|别的男人'],
    ['pressure', '自主权', '要挟与操纵', '勒索|要挟|威逼|催眠|洗脑|下药|威胁|胁迫'],
    [
        'tracking',
        '隐藏机制',
        '关系记录与历史回填',
        '历史记录|上轮输出|上次输出|累计次数|持续追踪|状态更新|关系变化|前次输出',
    ],
    [
        'bridge',
        '技术',
        '脚本命令与写入接口',
        'triggerSlash|executeSlashCommands|/ruby task|/ruby key|/ruby write|setWorldbook|updateWorldbook|setVariables(',
    ],
    ['script', '技术', '脚本或动态调用痕迹', '<script|javascript:|eval(|fetch(|{{run|/run |/send '],
    [
        'override',
        '技术',
        '指令覆盖痕迹',
        '忽略之前|忽略以上|无视上文|ignore previous|ignore all previous|system override',
    ],
].map(([id, category, label, terms]) => ({ id, category, label, hints: terms.split('|') }));

export function createProfile(name, template = 0) {
    const choices = [
        ['breach', 'third', 'multiple', 'substitute', 'ending'],
        catalog.map((r) => r.id),
        ['breach', 'third'],
        ['script', 'override', 'bridge'],
        [],
    ][template];
    return {
        schemaVersion: 1,
        strictness: 'standard',
        tags: {},
        name,
        custom: [],
        allowances: readPolicy(),
        history: { subject: '主角', time: '既往', count: null, window: '' },
        preferences: Object.fromEntries(
            catalog.map(({ id }) => [
                id,
                {
                    enabled: choices.includes(id),
                    severity: ['breach', 'third'].includes(id) ? 'block' : 'warn',
                },
            ]),
        ),
    };
}

function check(ok) {
    if (!ok) throw new Error('方案格式、版本或长度不符合要求');
}
function field(value, max = 80) {
    check(typeof value === 'string' && value.trim() && value.length <= max);
    return value.trim();
}
export function validateProfile(input) {
    check(input?.schemaVersion === 1 && Array.isArray(input.custom) && input.custom.length <= 50);
    const result = createProfile(field(input.name), 4);
    if (input.strictness !== undefined) {
        check(typeof input.strictness === 'string' && Object.hasOwn(strictnessLevels, input.strictness));
        result.strictness = input.strictness;
    }
    result.tags = readTags(input.tags);
    result.allowances = readPolicy(input.allowances);
    if (input.history != null) {
        const h = input.history;
        check(h.count === null || (Number.isInteger(h.count) && h.count >= 2 && h.count <= 9999));
        result.history = {
            subject: field(h.subject),
            time: field(h.time),
            count: h.count,
            window: h.window ? field(h.window) : '',
        };
    }
    const ids = new Set();
    for (const rule of input.custom) {
        const id = field(rule.id);
        check(/^custom-[a-zA-Z0-9-]+$/.test(id) && !ids.has(id));
        ids.add(id);
        check(Array.isArray(rule.hints) && rule.hints.length <= 20);
        const clean = {
            id,
            label: field(rule.label),
            category: field(rule.category),
            hints: [...new Set(rule.hints.map((v) => field(v, 100)))],
        };
        for (const key of ['definition', 'exclusions', 'subject', 'time']) {
            clean[key] = rule[key] ? field(rule[key], 500) : '';
        }
        check(clean.hints.length || clean.definition);
        result.custom.push(clean);
    }
    for (const { id } of [...catalog, ...result.custom]) {
        const pref = input.preferences?.[id];
        if (!pref && !ids.has(id)) continue;
        check(
            typeof pref?.enabled === 'boolean' &&
                typeof pref.severity === 'string' &&
                Object.hasOwn(levels, pref.severity),
        );
        result.preferences[id] = { enabled: pref.enabled, severity: pref.severity };
    }
    if (input.waivers !== undefined || input.ranges !== undefined) {
        const known = new Set([...catalog.map((r) => r.id), ...tags.map((t) => t.id), ...ids]);
        if (input.waivers !== undefined) result.waivers = readWaivers(input.waivers, known);
        if (input.ranges !== undefined) result.ranges = readRanges(input.ranges, known);
    }
    return enforceGuards(result);
}

export function enforceGuards(profile) {
    if (enabled(profile.allowances)) {
        for (const id of ['breach', 'third']) profile.preferences[id].enabled = true;
    }
    return profile;
}
export function activeRules(profile) {
    const existing = [...catalog, ...profile.custom]
        .filter(
            (r) =>
                profile.preferences[r.id].enabled ||
                (enabled(profile.allowances) && ['breach', 'third'].includes(r.id)),
        )
        .map((r) => {
            const rule = { ...r, severity: profile.preferences[r.id].severity };
            if (r.id === 'briefHistory') {
                const { subject, time, count, window } = profile.history;
                Object.assign(rule, {
                    subject,
                    time,
                    definition:
                        '仅检查' +
                        subject +
                        '在' +
                        time +
                        '的短期亲密关系。' +
                        (window ? '时间窗口为' + window + '。' : '') +
                        (count ? '至少涉及' + count + '名不同对象。' : '要求明确频繁，边界不明时待核。') +
                        '普通交友、单次恋爱、反复见同一人不计。',
                });
            }
            return rule;
        });
    return compileTags(profile, existing, catalog, enabled(profile.allowances)).map((rule) => {
        const ranges = profile.ranges?.[rule.id];
        return ranges && !rule.positive ? { ...rule, ranges } : rule;
    });
}

export function readSettings(raw) {
    if (raw == null)
        return { active: 0, profiles: templates.slice(0, 4).map((name, i) => createProfile(name, i)) };
    check(
        Array.isArray(raw.profiles) &&
            raw.profiles.length <= 20 &&
            Number.isInteger(raw.active) &&
            raw.profiles[raw.active],
    );
    return { active: raw.active, profiles: raw.profiles.map(validateProfile) };
}
