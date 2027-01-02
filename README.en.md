# SillyTavern CardInspector

[Stable release · v1.1.0](https://github.com/Windy-Sora/SillyTavern-CardInspector/releases/tag/v1.1.0) · [Changelog](CHANGELOG.md)

[简体中文](README.md) · English

Check a character card and its lorebooks for content you'd rather avoid before you start a chat. Pick your filters and CardInspector shows what matched, why it matters, and where to find it. Explanations and source excerpts stay collapsed until you open them.

## Installation

In SillyTavern, open **Extensions → Install extension** and paste the repository URL.

```text
https://github.com/Windy-Sora/SillyTavern-CardInspector
```

Refresh SillyTavern and open **CardInspector** in the extension settings. No build step is required.

Already installed? Update the extension and refresh the page. For a manual install, download `CardInspector-v1.1.0.zip` from the stable release. Extract the folder into `public/scripts/extensions/third-party/`. You should see `SillyTavern-CardInspector/manifest.json` directly inside it. Use one installation method to avoid duplicate entries.

## Review your filters

Turn on **Tag and preset guides** below the filters (off by default). Hold or right-click a preset to see its rules on their own. **My filters** shows the combined selection after manual exceptions. Keyboard users can focus a tag and press F2. Guides run locally without a model request.

## Your first scan

1. Pick a character card. Open **World Info** to check which embedded and external lorebooks are selected. If the list fails to load, refresh it and review the selection.
2. Select one or more filters. Any selected filter can trigger a warning. For example, choose **Cheating & betrayal** if you want to check for a broken exclusivity agreement. Open **Customize filters** to edit rules, or **Preferences & exceptions** to narrow their scope.
3. Select **Use SillyTavern connection** to use your chat model. To use a different model, open the gear menu and choose **Add connection**.
4. Choose a scan mode and click **Start scan**. Before confirming, check the destination, model, selected material, report language and request limit.

Use the globe icon to switch the interface language. All 346 built-in tags are searchable in English and Chinese. **Report language** can follow the interface or stay in English or Simplified Chinese. Your browser remembers the choice. Quotes keep their original wording.

## Choosing a scan mode

| Mode | When to use it | What to expect |
| --- | --- | --- |
| **Quick scan** (default) | A first look at a large card | Samples selected material in up to two requests. A hidden branch can go undetected. |
| **Full scan** | You want the model to see all selected material together | One request, subject to input and model context limits. No automatic retry. |
| **Deep review** | You want to check individual entries, follow up on ambiguous findings or understand how the card plays | Reviews sources and can make one additional request for a cited gameplay guide and impact analysis. |

## Check one topic without opening spoilers

Want to know if a character has a past relationship without reading the whole story? Open **Advanced tools**, pick the character and lorebooks, then choose **Relationship history**. Read the verdict first. Open the report only if you want the timeline and sources.

You can also choose **Gore and body horror**, **Crime and wrongdoing** or **Gross-out content**. Each analysis runs separately and leaves your main filters and rating unchanged. Copy a template to edit it, or import and export templates as JSON.

**Large inputs and retries.** Check the request limit before sending. A large analysis may run in batches. A negative batch can trigger one more check of selected passages. If a citation fails, review its surrounding text or retry the affected batch from the open report. Each retry can cost extra. A partial report can confirm an event without covering every route. Only deep review supports resuming after a reload.

## Reading a report

**Not recommended**, **Review recommended** and **No red flags found** reflect your filters and strictness setting. If you see **Scan incomplete**, check the coverage and error details before relying on the result.

In a deep review, start with **Gameplay overview**. Expand **Card analysis** for spoilers about the player's role, relationships, background tasks and practical advice. Each section links the finding to its sources. If a section is missing, the report distinguishes insufficient source material from a missing response, invalid text or an invalid citation.

**Impact on play** explains who is affected, which routes are involved, what triggers an event, whether you can avoid it and how long it lasts. A task configured to record an event is different from one that generates it. The review examines the configuration and cannot predict every playthrough. If the guide fails, the original findings remain available.

The filter for past intimacy with someone of the opposite sex covers partner-like physical intimacy with someone other than the player. Ordinary affection between friends or family falls outside its scope. Cheating and third-party interference have separate rules.

## Resuming a deep review

Pause waits for the current request. After a reload or restart, reopen the extension in the same browser at the same address and with the same account. Select **Resume deep review** and confirm the budget. You can also retry pending items or generate the guide separately. Keep the sources, rules, connection, model and report language unchanged.

The browser keeps progress, findings and notes for the latest deep review in IndexedDB for up to seven days. Finishing, discarding or starting another deep review clears the checkpoint. If storage is unavailable, progress lasts only until the page closes. Requests interrupted before a receipt arrives may be billed again.

## Connections, privacy and cost

- AI scans send selected card and lorebook text, rules and source references through SillyTavern to your chosen provider. This may include disabled entries and sensitive material. Only submit content you have permission to share. Scans do not require chat history.
- Separate connections use SillyTavern's secret store. For compatible endpoints, key bindings depend on the provider and full endpoint URL. If a key is **Unbound**, enter the model ID manually, save, and verify the destination before approving the binding. Use **↻** to fetch available models.
- Connection tests send a short fixed message. Tests and scans may incur API charges. Keep keys, private cards and full request logs out of public issues.

## Development

Use Node.js 24 and run `npm test` from the repository root. The included tests use mock connections and need no API key.

| Directory | Contents |
| --- | --- |
| `domain/` | Rules, extraction, evidence validation and ratings |
| `app/` | Scan orchestration, follow-up reviews and copy operations |
| `adapters/` | SillyTavern, model and file integrations |
| `ui/` | Card selection, connections, reports and help |

## License

Copyright © 2026 Windy-Sora

[MIT + NO CLAUDE License 1.0](LICENSE) (`LicenseRef-MITNC-1.0`). The license restricts certain parties. Read the full terms, especially Section 2, before using or redistributing this project. [Original license text](https://github.com/the-shop/mitnc/blob/main/versions/MITNC-1.0/LICENSE)
