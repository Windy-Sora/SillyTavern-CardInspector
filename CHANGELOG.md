# 更新日志 · Changelog

[简体中文说明](README.md) · [English guide](README.en.md)

## [1.0.0](https://github.com/Windy-Sora/SillyTavern-CardInspector/releases/tag/v1.0.0) · 2027-01-02

### 中文

首个稳定版。以下变化相对上一版公开的 0.6.0 代码。

- **独立专项**。在「高级功能」中单独选卡和世界书，检查感情史、血腥猎奇、违法犯罪或恶心重口。先显示结论，展开后再看细节。可以创建、复制、导入和导出自己的专项。
- **大世界书**。检查前估算容量，压缩重复触发词。专项可以分批处理，超长正文按段发送，保留原材料编号和相关后台任务。无法安全拆分时会提示缩小范围。
- **报告恢复**。单批失败时保留已完成的结果。在当前报告中可单独重查失败批次，或只发送有疑问的引文和附近文字。复核可能额外计费。
- **判定调整**。区分正则界面文字和实际展示的剧情，结合作者声明、否定语义与人物关系时间线判断。补充感情经历标签，收紧普通伤痕与情绪表达的判定边界。
- **证据核对**。内置专项核验引用，在初判未发现时可额外抽查候选片段。部分报告仍可能遗漏事件，检查未完成时请先查看提示。

从旧版升级时，在酒馆扩展管理中更新并刷新。手动安装的用户请更新原目录，避免同时加载两份插件。

### English

First stable release. Changes since the previous public 0.6.0 code.

- **Independent analyses.** Pick a card and lorebooks in Advanced tools. Check relationship history, gore and body horror, crime and wrongdoing, or gross-out content. Read the verdict before opening spoilers. Create, duplicate, import and export your own templates.
- **Large lorebooks.** Preflight checks estimate input size. Repeated trigger terms can be compacted. Analyses can split long passages into batches while retaining source IDs and linked tasks. If a safe split is impossible, narrow the selection.
- **Recovery.** Completed batches survive a failed sibling. From the open report, retry an affected batch or send only disputed citations and nearby text. Extra requests may incur charges.
- **Classification.** Scans distinguish interface text from story text in regex replacements and consider author notes, negation and relationship timelines. The release adds history filters and refines how minor injuries and figurative language are handled.
- **Evidence.** Built-in analyses check citations and may sample passages again after an initial negative. A partial report can miss events. Check the coverage notice before relying on it.

Update in SillyTavern’s extension manager and refresh. For manual installations, update the existing folder to avoid loading two copies.
