// Project structural references, never Ruby task text, script bodies or variable names.
export function projection(report) {
    const texts = report.texts.filter((f) => !f.format);
    const links = new Map(texts.map((f, i) => [f, { ref: i, links: [] }]));
    function link(f, value) {
        const meta = links.get(f);
        if (meta && meta.links.length < 12) meta.links.push(value);
    }
    report.deep.ruby.tasks.forEach((task, i) => {
        for (const role of ['inputs', 'prompts'])
            for (const f of task[role])
                link(f, {
                    ruby: i + 1,
                    role,
                    enabled: task.enabled,
                    gated: !!task.gated,
                    manual: !!task.manual,
                });
    });
    report.deep.variables.forEach((v, i) => {
        for (const role of ['reads', 'writes'])
            for (const use of v[role])
                link(use.fragment, { variable: i + 1, role, condition: use.condition });
    });
    for (const { source, target } of report.deep.keywords)
        if (links.has(target)) link(source, { mayTrigger: links.get(target).ref });
    return { texts, hits: report.hits, gaps: report.gaps, links };
}

const notes = new Set([
    '脚本及外部资源仅做静态检查',
    'RUBY 仅核对配置，未读取聊天书或运行时输出',
    '变量取值和条件可达性未验证',
    '正则触发条件未执行',
    '多个条目同键，无法确认运行时取值',
    '存在未解析的卡扩展',
]);
export function assess(result) {
    const gaps = [...new Set(result.gaps)];
    const limits = gaps.filter((g) => notes.has(g));
    const errors = gaps.filter((g) => !notes.has(g));
    const active = result.hits.filter((h) => h.state !== 'excluded');
    const matches = active.filter((h) => h.rule.positive);
    const findings = active.filter((h) => !h.rule.positive);
    const excluded = result.hits.length - active.length;
    const complete =
        result.semantic?.total > 0 && result.semantic.reviewed === result.semantic.total && !errors.length;
    return {
        ...verdictFor(findings, complete, limits),
        findings,
        ...(matches.length ? { matches } : {}),
        excluded,
        limits,
        errors,
        complete,
    };
}

export function verdictFor(findings, complete, limits) {
    const definite = findings.filter((h) => ['confirmed', 'forced'].includes(h.state));
    const blocked = definite.some((h) => ['block', 'serious'].includes(h.rule.severity));
    const verdict = !complete
        ? '检查未完成'
        : blocked
          ? '不建议游玩'
          : findings.length || limits.length
            ? '谨慎游玩'
            : '未发现雷点';
    return { verdict, definite: definite.length };
}
