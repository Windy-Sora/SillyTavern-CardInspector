import { axes } from '../domain/dimensions.js';
import { translate, reportLocale } from './locale.js';
import { localizedLabel } from './tag-display.js';

// Bind a report once. Late evidence expansion uses the language chosen before submission.
const english = {
    感情经历专项: 'Relationship history',
    '已选标签 · ': 'Selected tags · ',
    ' · 有提示': ' · Flagged',
    '仅列出勾选范围。快速检查可能提前结束，未提示不代表已逐项排除。':
        'These are the selected tags. Quick scans can stop early, so unflagged tags may not have been ruled out.',
    ' · 正则替换文本 · AI 判定': ' · Regex replacement · AI finding',
    '本地扩展关键词（不计入评级）': 'Local extension keywords (unrated)',
    '仅表示字面匹配，可能来自按钮、注释或代码。可提取的正则剧情由 AI 另行判断。':
        'Literal matches may come from buttons, comments or code. The model evaluates extracted replacement text separately.',
    '仅展示前 30 处。': 'Showing the first 30 locations.',
    '浏览器存储异常，断点可能未保存或清除。请先保留此页面。':
        'Browser storage failed. Progress may not have been saved or cleared. Keep this page open.',
    '断点保存在此浏览器，7 天内可继续。': 'Saved in this browser for up to 7 days.',
    '断点无效，请清除后重新检查。': 'Invalid checkpoint. Discard it and start again.',
    '其他页面正在检查或已更新断点，请刷新后重试。':
        'Another tab is reviewing or updated this checkpoint. Reload and try again.',
    '仅复核剩余疑点 · ': 'Review pending items only · ',
    单独生成玩法解析: 'Generate guide only',
    '没有可恢复的玩法解析。': 'No guide to resume.',
    '没有需要恢复的疑点复核。': 'No pending items to review.',
    '疑点复核已完成，可单独生成玩法解析。': 'Review complete. You can generate the guide separately.',
    '本次复用已核实条目 ': 'Verified items reused: ',
    ' · 此前请求 ': ' · Previous requests: ',
    继续深度审查: 'Resume deep review',
    '已有深度审查正在运行。': 'A deep review is already running.',
    '无法核对已保存的材料，未发起请求。': 'Could not verify saved sources. No request sent.',
    '角色卡、世界书或后台配置已变化，请重新检查。':
        'Card, lorebook or background settings changed. Start a new scan.',
    '选材或检查规则已变化，请恢复原设置或重新检查。':
        'Sources or rules changed. Restore your selection or start a new scan.',
    '连接、模型或报告语言已变化，请恢复原设置或重新检查。':
        'Connection, model or report language changed. Restore your settings or start a new scan.',

    '其中重试 ': 'Retries: ',
    接口或模型不存在: 'Endpoint or model not found',
    网关响应异常: 'Bad gateway',
    模型服务暂时不可用: 'Model service temporarily unavailable',
    网关响应超时: 'Gateway timeout',
    '接口额度不足。': 'Insufficient API credit.',
    '模型接口拒绝了请求，请检查密钥、模型和额度。':
        'Provider rejected the request. Check the key, model and credit.',
    '接口返回的内容不是有效 JSON。': 'The API returned invalid JSON.',
    '模型请求失败，请检查网络和接口连接。': 'Check your network and connection settings.',
    '模型请求超时。': 'The model request timed out.',
    '连续两次未获得有效证据，已停止补查。':
        'Two consecutive attempts produced no verified evidence. Further checks stopped.',
    '初审未返回可用回执，已停止逐项补查。':
        'Initial review returned no usable receipt. Item-by-item follow-ups stopped.',
    '预算不足，检查未完成': 'Scan budget exhausted. Review incomplete.',
    '文本补全未返回有效内容。': 'Text completion returned no usable content.',

    脚本标记: 'Script marker',
    外部地址: 'External URL',
    网络调用: 'Network request',
    命令桥接: 'Command bridge',
    写入接口: 'Write API',
    'HTML 渲染': 'HTML rendering',
    '深度审查 · 已过滤原文': 'Deep review · Source text hidden',
    ' 条书目 · ': ' entries · ',
    ' 个字段 · ': ' fields · ',
    ' 处字面线索': ' literal matches',
    '按已选偏好扫描。以下是配置引用和字面线索，否定与条件句也可能命中。禁用条目可能被插件直接读取，不能据此断言情节发生。':
        'These configuration references and keyword matches reflect your selection. Negations and conditions can match too. Plugins may read disabled entries directly. A match alone does not establish that an event occurs.',
    'RUBY 启用任务 ': 'Enabled Ruby tasks: ',
    ' 个，其中 ': ' · Referencing disabled prompts: ',
    ' 个引用禁用提示。': '.',
    'RUBY · 输入 → 任务 → 输出': 'Ruby · Input → Task → Output',
    '优先复核 · 提示含绝对雷点字面线索': 'Review first · Prompt matches a blocked term',
    '预设 ': 'Preset ',
    启动任务: 'Startup task',
    '任务 ': 'Task ',
    未启用或状态未知: 'Disabled or unknown',
    手动: 'Manual',
    导演调度: 'Director-managed',
    周期调度: 'Scheduled',
    有关键词门槛: 'Requires a keyword',
    '配置位置 ': 'Slots: ',
    附加指令已配置: 'Extra instructions configured',
    '参考候选 ': 'Possible inputs: ',
    无: 'None',
    ' → 提示 ': ' → Prompt: ',
    未定位: 'Not located',
    输出键已配置: 'Output key configured',
    输出未知: 'Unknown output',
    输出配置为禁用: 'Disabled output',
    输出配置为常驻: 'Always-on output',
    输出非常驻: 'Conditional output',
    '读取先前输出 ': 'Reads earlier output from ',
    本任务: 'This task',
    '提示内线索 ': 'Prompt matches: ',
    '含参考的线索 ': 'Matches including references: ',
    常驻标记: 'Always on',
    触发待核: 'Trigger unverified',
    '配置概率 ': 'Probability: ',
    '跨条目候选链 · 未验证可达性': 'Possible entry chains · Reachability unverified',
    变量读写与条件: 'Variable access and conditions',
    '变量 ': 'Variable ',
    '写入 ': 'Writes: ',
    未找到: 'Not found',
    '读取 ': 'Reads: ',
    '〔条件附近〕': ' [near condition]',
    正则与脚本迹象: 'Regex and script indicators',
    '世界书字面关键词关联 · 仅候选': 'Possible lorebook keyword links',
    '再看 20 条': 'Show 20 more',
    附近含否定或限制: 'Nearby negation or restriction',
    附近含条件或判定: 'Nearby condition or check',
    '事件链分支过多，已截断': 'Event chain truncated due to excessive branching.',
    事件链展示达到上限: 'Event chain display limit reached.',
    脚本及外部资源仅做静态检查: 'Scripts and external resources were checked statically only.',
    'RUBY 仅核对配置，未读取聊天书或运行时输出':
        'Ruby configuration only. Chat lorebooks and runtime output were not read.',
    '扩展结构过大，未完全提取': 'Extension data too large. Extraction incomplete.',
    正则触发条件未执行: 'Regex triggers were not evaluated.',
    '关键词比对已用完本地计算预算，仅展示部分关联':
        'Keyword matching reached the local processing limit. Only some links are shown.',
    'RUBY 预设过多，部分跳过': 'Some Ruby presets exceeded the limit and were skipped.',
    'RUBY 活动预设不明确': 'Active Ruby preset unclear.',
    'RUBY 引用未在选定书中找到': 'Ruby reference missing from selected lorebooks.',
    '多个条目同键，无法确认运行时取值': 'Duplicate entry keys. Runtime value unknown.',
    'RUBY 任务结构未知': 'Unknown Ruby task format.',
    'RUBY 参考变量重名': 'Duplicate Ruby reference variable names.',
    'RUBY 任务过多，部分跳过': 'Ruby task limit reached. Some tasks were skipped.',
    'RUBY 引用过多，部分跳过': 'Ruby reference limit reached. Some references were skipped.',
    'RUBY 历史输出来源未知': 'Unknown source of previous Ruby output.',
    '含动态变量名，静态分析无法还原': 'Dynamic variable names cannot be resolved statically.',
    '变量引用较多，仅分析前 4000 处': 'Only the first 4,000 variable references were analyzed.',
    变量取值和条件可达性未验证: 'Variable values and condition reachability are unverified.',
    补查失败: 'Follow-up failed',
    复核未完成: 'Review incomplete',
    复核失败: 'Review failed',
    '未发起请求。': 'No request sent.',
    所选材料未能完整读取: 'Could not read all selected material.',

    角色描述: 'Character description',
    开场白: 'First message',
    场景: 'Scenario',
    性格: 'Personality',
    系统提示: 'System prompt',
    对话示例: 'Example dialogue',
    作者备注: 'Creator notes',
    历史后指令: 'Post-history instructions',
    '取消标记 · ': 'Unmark · ',
    标记: 'Mark · ',
    'AI 判定说明': 'AI explanation',
    复制位置: 'Copy location',
    已复制位置: 'Location copied',
    请手动复制上方位置: 'Copy the location above manually',
    '备选开场 ': 'Alternate greeting ',
    '〔禁用〕': ' [disabled]',
    ' · Ruby 后台引用': ' · Referenced by Ruby',
    ' · 第 {line} 行': ' · Line {line}',
    ' · 范围待核': ' · Scope uncertain',
    '涉及未成年人安全，仅显示风险类别和位置。':
        'Minor safety concern. Only the category and location are shown.',
    定位与反馈: 'Location and feedback',
    依据与原文位置: 'Evidence and source location',
    '已启用的后台任务可能读取此处，详见「查看后台关联」。':
        'An enabled task can read this passage. See background links.',
    '扩展中的字面线索，仅做本地检查。': 'Literal match in extension data. Checked locally only.',
    '暂无判定摘要。': 'No explanation available.',
    '关联依据 · ': 'Supporting source · ',
    误报: 'False positive',
    '查看原文片段（可能剧透或含敏感内容）': 'Show excerpt (possible spoilers or sensitive content)',
    角色字段: 'Card fields',
    书目: 'Lorebook entries',
    'Ruby 任务': 'Ruby tasks',
    已核对: 'Checked',
    记录: 'Logging',
    条件推进: 'Conditional progression',
    主动生成: 'Active generation',
    待核: 'Uncertain',
    '首轮通过 ': 'Verified on first pass: ',
    ' 项，补查通过 ': '. Follow-up: ',
    ' 项。引用已核对不代表风险无遗漏。': '. Valid citations do not guarantee complete detection.',
    '定向复核通过 ': 'Targeted reviews verified: ',
    ' 项，更新 ': '. Changes: ',
    ' 项。': '. ',
    '更新编号 ': 'Changed IDs: ',
    '另有 ': 'Another ',
    ' 项超出复核上限，仅保留初审。': ' exceeded the review limit and kept their initial results.',
    ' 用途有分歧，初审为': ' has conflicting roles. First pass: ',
    '，复核为': ', review: ',
    ' · 手动': ' · Manual',
    ' · 有触发门槛': ' · Conditional',
    未验证: 'Unverified',
    '分类结果 · ': 'Tag results · ',
    ' 项': '',
    '本地辅助分析 · ': 'Local analysis · ',
    '已选 ': 'Selected sources: ',
    ' 个来源 · 模型排除 ': ' · Excluded from AI: ',
    ' 处': ' passages',
    '抽查回执 · 已确认 ': 'Sample verified · ',
    ' 项材料': ' items',
    摘录: 'Extraction',
    盲读: 'Blind read',
    成立依据: 'Supporting evidence',
    反证: 'Counterevidence',
    裁决: 'Decision',
    '（复用 ': ' (reused: ',
    用量不完整: 'Incomplete usage data',
    ' · 复核依据 ': ' · Review notes: ',
    '已排除 ': 'Excluded: ',
    ' 处（范围或豁免）': ' (scope or exceptions)',
    '范围外 · ': 'Outside scope · ',
    '本次只查喜好，未进行避雷判断。': 'Only preferences were checked. No risk verdict.',
    '宽松模式保留可选分支和待核线索，未计入评级。':
        'Relaxed mode lists optional and uncertain findings without raising the rating.',
    ' 处不在所选范围内，可在「检查范围与用量」查看。': ' outside your scope. See Coverage and usage.',
    查看更多位置: 'More locations',
    返回选材: 'Back to selection',
    进行全量检查: 'Run full scan',
    检查范围与用量: 'Coverage and usage',
    后台关联与复查: 'Background links and feedback',
    查看后台关联: 'View background links',
    修正工作台: 'Repair workspace',
    漏报: 'False negative',
    '标记仅供本次复查，不上传。': 'Marks stay in this review and are never uploaded.',
    ' 第': ' · Line ',
    行: '',
    '依据 · ': 'Sources · ',
    玩法速览: 'Gameplay overview',
    '展开卡片解析 · 含剧透': 'Card analysis · Spoilers',
    缺少材料依据: 'Insufficient source material',
    模型未返回: 'Not returned by the model',
    正文无效: 'Invalid section text',
    引用无效: 'Invalid citation',
    '雷点影响 · ': 'Impact on play · ',
    ' 项已解析': ' analyzed',
    '局部、明显、核心表示对玩法的影响范围，避雷结论见顶部。':
        'Local, significant and central describe gameplay impact. The verdict appears above.',
    ' 个标签未完成解析，详见下方审查证据。': ' tags lack an impact analysis. See the evidence below.',
    '最后一次解析用量 · ': 'Final analysis · ',
    ' Token，已计入总量': ' tokens, included in the total',
    明确设定: 'Confirmed',
    强制剧情: 'Unavoidable event',
    可选分支: 'Optional branch',
    待确认: 'Needs verification',
    喜好检查未完成: 'Preference check incomplete',
    喜好检查结果: 'Preference results',
    '已发现雷点，检查未完成': 'Risk found · Scan incomplete',
    检查未完成: 'Scan incomplete',
    不推荐: 'Not recommended',
    谨慎核查: 'Review recommended',
    抽查未发现雷点: 'No red flags in the sample',
    当前标准下无雷点: 'No red flags at this strictness',
    无雷点: 'No red flags found',
    '快速检查未能完成，未自动转为全量检查。': 'Quick scan incomplete. No automatic full scan was sent.',
    '已一次提交全部 ': 'Sent all ',
    ' 段。': ' passages in one request. ',
    '模型未确认完整覆盖。': 'The model did not confirm full coverage.',
    '初筛证据不足，已转入全面审查。': 'Insufficient evidence in the first pass. A full review followed.',
    '已提交 ': 'Sent ',
    ' 段，命中后提前结束。': ' passages. Stopped after a match.',
    '仅抽查 ': 'Sampled ',
    ' 段，未查部分仍可能有遗漏。': ' passages. Unchecked passages may contain other risks.',
    '部分内容未能核对，不能排除其他风险。': 'Some material could not be verified. Other risks may remain.',
    '部分内容只能静态检查，详见下方检查范围。':
        'Some material could only be checked locally. See coverage below.',
    '快速避雷 · 已核对所选材料，仅列代表性结果。':
        'Quick scan · All selected material checked. Representative results only.',
    '已核对所选材料。': 'All selected material checked.',
    卡: 'Card ',
    内嵌书: 'Embedded lorebook ',
    外部书: 'External lorebook ',
    豁免: 'Exempt',
    未发现: 'Not found',
    未确认: 'Unconfirmed',
    怎么玩: 'How to play',
    人物与关系: 'Cast and relationships',
    后台如何推进: 'Background mechanics',
    游玩建议: 'Tips',
    影响范围: 'Scope',
    触发方式: 'Trigger',
    能否避开: 'Avoidability',
    持续性: 'Duration',
    无法确定: 'Unknown',
    不确定: 'Unknown',
    局部: 'Local',
    明显: 'Significant',
    核心: 'Central',
    '。': '. ',
    ' Token': ' tokens',
    '首轮没有可引用的玩法笔记，已跳过解析。': 'No cited gameplay notes were available. Guide skipped.',
    '审查未完成，已跳过玩法解析。': 'Review incomplete. Guide skipped.',
    '玩法解析未完成，原审查结果已保留。':
        'Gameplay analysis incomplete. The original review is still available.',
    仅涉及玩家本人: 'Player only',
    已核实疑点: 'Question resolved',
    '复核找到反证，已排除此疑点': 'Review found counterevidence and cleared this item.',
    '证据不足，保留待核': 'Insufficient evidence. Left for review.',
    '关系复核未完成，保留初判': 'Relationship review incomplete. Initial result kept.',
    关系复核补充依据: 'Additional relationship evidence found',
    关系复核未增加命中: 'No further relationship findings',
    '已尝试补查，仍有未核实的内容': 'Follow-up attempted. Some content remains unverified.',
    已补查并核对回执: 'Follow-up verified',
    '关系复核失败，保留初判': 'Relationship review failed. Initial result kept.',
    '复核失败，保留待核': 'Review failed. Left for review.',
    '检查未完成，请重试': 'Scan incomplete. Try again.',
    '模型拒绝了这次检查，或回复被内容过滤。': 'The model declined or the response was filtered.',
    '模型输出达到长度限制，回复被截断。': 'The output limit cut the response short.',
    '接口没有返回正常结束的模型回复。': 'The model did not finish normally.',
    '模型没有返回正文。': 'The model returned no text.',
    '模型回复不是完整的 JSON。': 'The JSON response is incomplete.',
    '模型回复缺少命中列表。': 'The response omitted the list of findings.',
    '模型返回的命中条数超出约定。': 'The model returned too many findings.',
    '已读编号缺失、重复或不属于本次抽查。': 'Missing, duplicate or unexpected sample IDs.',
    '快速检查未完成，请检查接口连接或重试。': 'Quick scan incomplete. Check your connection or retry.',
    '材料为空或所选规则超过快速预算，未发起请求。':
        'No material or too many rules for the quick scan budget. No request sent.',
    '全局判定或引用无效，已保留逐项证据':
        'Invalid overall verdict or citations. Individual evidence retained.',
    '部分疑点复核未通过，已保留初审证据': 'Some follow-ups failed validation. First-pass evidence retained.',
    '全局标签核对未完成，保留已验证证据': 'Tag review incomplete. Verified evidence retained.',
    '所选材料未能完整读取，未发起请求。': 'Could not read all selected material. No request sent.',
    '完整输入超过字符上限，未发起请求。请减少选材。':
        'Input exceeds the limit. Select less material. No request sent.',
    '全量请求失败，请检查模型上下文容量、接口或超时设置。未自动重试。':
        'Full scan failed. Check context size, connection and timeout. No automatic retry.',
    '模型返回被截断，未自动补发。': 'Response truncated. No automatic retry.',
    '模型回复不完整或证据校验失败，未自动补发。':
        'Incomplete response or invalid evidence. No automatic retry.',
    来源读取失败: 'Source unavailable',
    无可扫描文本: 'No text to scan',
    '部分书目不可用，扫描仅覆盖确认清单':
        'Some lorebooks were unavailable. Only confirmed sources were scanned.',
    密钥无效或已过期: 'Invalid or expired key',
    当前密钥没有访问权限: 'Access denied for this key',
    提交内容过大: 'Request too large',
    请求过于频繁或额度不足: 'Rate limit or quota exceeded',
    接口请求失败: 'API request failed',
    '输出预算不足，检查未完成': 'Output budget exhausted. Review incomplete.',
    '正文超过 560000 字符，未发起请求。请减少选材。':
        'Over 560,000 characters. Select less material. No request sent.',
    '没有可检查的正文，未发起请求。': 'No text to inspect. No request sent.',
};

const protocolValues = new Set(['不确定', ...Object.values(axes).flatMap((axis) => axis.values)]);
export function reportCopy(locale = reportLocale()) {
    function t(key, params) {
        if (locale === 'en' && Object.hasOwn(english, key) && !params) return english[key];
        return translate(locale, key, params);
    }
    const label = (rule) => localizedLabel(rule, locale);
    const impact = (value) =>
        Object.values(value)
            .map((items) => items.map((v) => t(v)).join(t('、')))
            .join(' · ');
    const number = (n) => n.toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN');
    // Translate only first-party diagnostics, never the user's evidence or custom titles.
    function notice(source) {
        if (locale !== 'en' || !source) return source;
        if (Object.hasOwn(english, source)) return t(source);
        if (source.includes(' · ')) return source.split(' · ').map(notice).join(' · ');
        if (source.endsWith('。未发起请求。'))
            return notice(source.slice(0, -'。未发起请求。'.length)) + ' No request sent.';
        const text = t(source);
        if (text !== source || !/\p{Script=Han}/u.test(source)) return text;
        return source
            .replace(/^世界书关联较多，仅展示前 (\d+) 对$/, 'Only the first $1 lorebook links are shown.')
            .replace(
                /^已合并 (\d+) 条跨书副本，保留各来源位置。$/,
                'Merged $1 duplicate lorebook entries. All locations retained.',
            )
            .replace(/^仍有 (\d+) 项证据未验证$/, '$1 evidence items remain unverified.')
            .replace(/^已读回执只覆盖 (\d+\/\d+) 项。$/, 'The receipt covers only $1 items.')
            .replace(
                /^(\d+) 条命中的标签、正文引用或证据组合无效。$/,
                '$1 findings have invalid labels, citations or evidence.',
            )
            .replace(/^本地关键词线索只保留前 (\d+) 处$/, 'Local keyword matches limited to $1.')
            .replace(
                /^逐项审查需要核对 (\d+) 项、(\d+) 字符.*$/,
                'Deep review needs $1 items and $2 characters. Limit: 600 items or 480,000 characters. Select less material or change mode.',
            );
    }
    const stats = (tags, locations) =>
        locale === 'en'
            ? `Tags: ${tags} · Evidence locations: ${locations}`
            : `${tags} 个标签 · ${locations} 处证据`;
    const requests = (n) => (locale === 'en' ? `Requests: ${n} · ` : `${n} 次请求 · `);
    // Translate only whole protocol tokens repeated in generated prose.
    function explanation(text) {
        if (locale !== 'en') return text;
        const gap = (char) => (/[a-z0-9]/i.test(char ?? '') ? ' ' : '');
        return text.replace(/\p{Script=Han}+/gu, (word, index) => {
            if (!protocolValues.has(word)) return word;
            return gap(text[index - 1]) + t(word) + gap(text[index + word.length]);
        });
    }
    return { explanation, stats, requests, t, label, impact, number, locale, notice };
}
