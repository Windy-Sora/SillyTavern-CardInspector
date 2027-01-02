// Topic IDs and related links are shared with the Chinese guide.
export const englishHelp = {
    start: {
        title: 'How do I check my first card?',
        aliases: 'start beginner first scan language English Chinese',
        steps: [
            [
                'Open from the character editor',
                'Save edits first. The shield next to Advanced Definitions opens the card you are editing.',
            ],
            [
                'Scan several cards',
                'Opt into trust at quick scan confirmation and set the first input estimate limit. The next five eligible quick scans send selected materials directly and may incur charges. Changed models, over-limit estimates and duplicate reports require confirmation. Revoke below the modes or close the panel.',
            ],
            [
                'Keep chatting',
                'Run in background or close the running dialog. Tap the floating status to return. Progress uses the request ceiling and can finish early. Keep this tab open. Use Cancel to stop.',
            ],
            [
                'Recheck a large lorebook',
                'Large deep scans split automatically. This panel can reuse identical requests after validation, including successful repairs. Savings estimate skipped first-pass input only, not billing. Shared context changes can invalidate several batches. Follow-up reviews and analysis may still incur charges. Uncheck reuse for a fresh scan.',
            ],
            [
                'Pick a character card',
                'The current character is selected by default. Click the portrait to search or sort. Scan remembers manual lorebook choices by character. Choose Restore linked books to follow the card again.',
            ],
            [
                'Where are my results?',
                'History stores up to 50 reports per account in this browser for 30 days, subject to size limits. Search, delete or clear them here. Reports may contain spoilers. With matching sources and settings you can open a previous report for free before sending, or run a new check. Incomplete reports are never reused.',
            ],
            [
                'Choose what to avoid',
                'Select Cheating & betrayal if that is a dealbreaker. You can select several filters.',
            ],
            [
                'Start with Quick scan',
                'If chat already works, choose Use SillyTavern connection. Click Start scan, check the destination and confirm.',
            ],
            [
                'Choose a report language',
                'The globe changes the interface. On the confirmation screen, Report language can follow the interface or stay in English or Simplified Chinese. Your browser remembers the choice. Source excerpts keep their original language.',
            ],
        ],
    },
    connections: {
        title: 'How do I connect a model?',
        aliases: 'API key DeepSeek OpenAI Gemini provider connection test endpoint',
        steps: [
            [
                'Use your chat model',
                'Select Use SillyTavern connection. To scan with a different model, add a separate connection.',
            ],
            [
                'Save a connection',
                'Open the gear, choose Add connection, select a provider, enter a key and model, then save. Switch connections from the main panel.',
            ],
            [
                'Find the model name',
                'Click ↻ to load models or type the exact model ID. For a compatible service, copy the base URL from your provider.',
            ],
            [
                'Bind an existing key',
                'If a key says Unbound, enter the model manually first. Save and verify the provider and full URL before approving the binding.',
            ],
        ],
    },
    books: {
        title: 'Which lorebooks should I select?',
        aliases: 'world info WI embedded linked external refresh',
        steps: [
            [
                'Start with the defaults',
                'Embedded lorebooks travel with the card. Linked lorebooks are separate books assigned by the author. Available linked books are selected automatically.',
            ],
            [
                'Add a separate book',
                'Import it into SillyTavern, then open World Info in CardInspector. Search by title and tick each book you need.',
            ],
            ['Scan just the card', 'Clear the embedded and external lorebook selections.'],
        ],
    },
    modes: {
        title: 'Which scan mode should I use?',
        aliases: 'quick full deep review cost tokens budget usage speed',
        steps: [
            [
                'Quick scan for browsing',
                'Samples key passages and makes at most two requests. A clean sample can still miss a hidden route.',
            ],
            [
                'Full scan for a complete read',
                'Sends the selected card text and lorebooks in one request. Check that your model can fit them.',
            ],
            [
                'Deep review for evidence',
                'Checks individual sources and revisits uncertain findings. Start with the overview, then expand the guide for relationships and mechanics. Impact on play covers who is affected, triggers, duration and ways to avoid an event.',
            ],
            [
                'Check the cost',
                'Quick scan usually uses fewer tokens. Open Coverage and usage for counts. Your provider’s bill shows the actual charge.',
            ],
        ],
    },
    risks: {
        title: 'Tag and preset guides, my filters and strictness',
        aliases:
            'tag guide preset guide filter summary exceptions preview related tags F2 long press right click dealbreaker tag search preset strictness selection',
        steps: [
            [
                'Where is the switch?',
                'Turn on Tag and preset guides below the filters on the Scan tab. It starts off and this browser remembers your choice. You can still hold, right-click or press F2 in the preset editor to set severity when guides are off.',
            ],
            [
                'Read a preset',
                'Hold a preset to see its standalone settings. Choose a check to read its definition. Preview a draft in the preset editor before saving it.',
            ],
            [
                'What am I checking?',
                'My filters shows the combined dealbreakers, warnings, strictness and exceptions. Any match counts. Manual overrides take precedence until you restore preset settings. Unselected tags do not imply acceptance.',
            ],
            [
                'Do exceptions allow cheating?',
                'A player-centered harem requires prior agreement. An all-female setting only exempts the setting itself. Cheating and third-party interference are still checked. Expand Preferences & exceptions for details. Each custom exception applies only to its linked check.',
            ],
            [
                'Look up a tag',
                'Hover and choose View details, right-click, or focus a button and press F2. On mobile, hold for half a second. Tap to toggle and swipe to scroll.',
            ],
            [
                'Compare similar tags',
                'Open a filter and choose a tag. Follow related tags to compare them, then use Back to retrace your steps. Expand Tag details for aliases and IDs.',
            ],
            [
                'Does browsing change my filters?',
                'The main panel is read-only when browsing definitions. Edit a preset to change how a tag is handled, then save. Looking up tags never calls the model.',
            ],
            [
                'Select anything you want to avoid',
                'Any selected risk can trigger a warning. Search by English or Chinese name, alias, tag ID or VNDB reference. Hold a tag, right-click or press F2 to see its definition.',
            ],
            [
                'Decide how to treat optional routes',
                'Edit a preset and open Strictness. Standard flags optional and uncertain findings for review. Relaxed keeps that evidence without raising the rating. Strict treats even an optional dealbreaker as a reason to avoid the card.',
            ],
        ],
    },
    waivers: {
        title: 'How can I allow a harem but still flag betrayal?',
        aliases: 'exception exemption scope NTR harem consent all female trigger depiction',
        steps: [
            [
                'Allow consensual relationships',
                'Keep your filters selected. Open Preferences & exceptions and allow a player-centered harem. An affair outside the agreed group can still trigger a warning.',
            ],
            [
                'Allow an all-female setting',
                'This excuses the setting alone. The scan still checks for violations of relationship agreements.',
            ],
            [
                'Write your own exception',
                'Open Custom exceptions, pick a preset and filter, and explain what you accept. Any matching exception for that filter is enough.',
            ],
            [
                'Limit a filter with Scope',
                'Select a preset, open Scope and choose a filter. For unavoidable deaths of the player or another lead, select Player, Main character and Unavoidable. Add Background task to narrow it further.',
            ],
            [
                'Skip passing mentions',
                'Choose On-page detail under Depiction. A background mention is a brief reference. A plot event occurs without showing the process. Core gameplay and Background generation are separate options. Logging alone does not count as generation.',
            ],
            [
                'Combine conditions',
                'Within a section, any checked option works. Different sections must match the same event. Add an alternative for another combination. Blank sections are unrestricted. If two presets check the same tag, one unrestricted preset keeps that tag unrestricted.',
            ],
            [
                'Restore preset exceptions',
                'Global exceptions persist across preset changes. Choose Use preset defaults to remove the overrides.',
            ],
        ],
        example: 'Example exception: The event happens only in a dream and never occurs after waking.',
    },
    rules: {
        title: 'How do I write a custom filter?',
        aliases: 'keywords criteria custom rule subject time frame edit delete',
        steps: [
            [
                'Describe the behavior',
                'Searching for “ex” alone can flag returning belongings. Specify what bothers you, when it matters and what you would accept.',
            ],
            [
                'Add a rule',
                'Go to Customize filters, create or edit a preset, then open Advanced settings → Custom rules → Add custom rule. Enter keywords or criteria, or both.',
            ],
            [
                'Save both changes',
                'Click Save rule, then Save preset. Use Custom rules again to edit or delete a rule.',
            ],
        ],
        example:
            'Name: Flirting with an ex\nCategory: Relationships\nKeywords, one per line:\nrekindled romance\nstill seeing an ex\nCriteria: Flirts with or dates an ex.\nExceptions: Returning belongings, discussing work or declining an advance.\nSubject: The player’s partner\nTime frame: After agreeing to exclusivity',
    },
    report: {
        title: 'How do I read a warning?',
        aliases: 'summary evidence citations UID warning AI Ruby verdict report language',
        steps: [
            [
                'Read the explanation first',
                'Expand AI explanation for the reason. Open Evidence and source location to check the passage yourself. Use the UID to locate a lorebook entry.',
            ],
            [
                'Review recommended or Not recommended?',
                'Review recommended can mean an optional route or uncertain evidence. Not recommended means a serious match under your selected filters and strictness.',
            ],
            [
                'Check coverage',
                'No red flags in the sample covers only the passages sampled. No red flags found means the scan found none of your selected risks. For an incomplete scan, check Coverage and usage before drawing conclusions.',
            ],
            [
                'Why did a disabled entry appear?',
                'An active Ruby task may read it directly. Check the task references under Coverage and usage.',
            ],
        ],
    },
    plans: {
        title: 'How do I save or share presets?',
        aliases: 'export import JSON copy duplicate hide reset',
        steps: [
            [
                'Save your selection',
                'Choose Customize filters, then Save current selection. Give it a name and select Show on main screen.',
            ],
            [
                'Share a preset',
                'Select the export boxes and choose Export selected. Your friend can import the JSON file on the management screen. Duplicate presets are skipped.',
            ],
            [
                'Find a hidden button',
                'Search for its preset name and enable Show on main screen again. Resetting the layout hides custom buttons without deleting them.',
            ],
        ],
    },
    privacy: {
        title: 'What gets sent to the model?',
        aliases: 'chat history privacy data provider API key secrets',
        steps: [
            [
                'Selected material only',
                'CardInspector does not read chat history. After confirmation, the model receives selected text, rules and exceptions. Disabled entries may be included.',
            ],
            [
                'Check the destination',
                'Review the connection and model before sending. For private cards, use a provider you trust.',
            ],
            [
                'Where are keys stored?',
                'Keys stay in SillyTavern’s key store. Removing a connection does not delete its key.',
            ],
        ],
    },
    faq: {
        title: 'Why did my scan fail or miss something?',
        aliases: 'troubleshooting error 401 429 timeout false positive false negative',
        steps: [
            ['Start scan is disabled', 'Wait for the card to load and select at least one active filter.'],
            [
                'How do I run an advanced analysis?',
                'Select a connection and open Analyses. Choose a character at the top, then expand World info to select books or choose Card only. Each character keeps its own selection during this visit. Main screen choices stay unchanged. Use the list to run a built-in analysis or create your own. Expand a template to review, copy or export it. Built-in results show the verdict first and hide spoilers until expanded. Check the request limit before sending. Large sources may use multiple batches. You can retry failed batches in the open report. If excerpts do not match, confirm a separate targeted review of up to eight claims and nearby passages. Extra usage is shown separately. Results do not affect basic ratings. History tags are still available in filter management.',
            ],
            [
                'How do I share an analysis?',
                'Click a name to edit, copy or export. With multiple saved analyses, choose Batch export to select several. Read the prompt before importing. Names are disambiguated by default. Duplicate instructions and output settings are skipped. Importing never starts a request.',
            ],
            [
                'Are regex replacements checked?',
                'The model can review story text extracted from card regex replacements, subject to the scan mode. Patterns, script blocks, styles and comments are excluded. Text generated at runtime may be missed. Local extension keywords under coverage and usage do not affect the rating.',
            ],
            [
                'A book is missing',
                'Click Refresh list. Previously selected books are reselected when available. Books you manually cleared stay unchecked.',
            ],
            [
                'The connection failed',
                'Open the gear and test the current connection. For 401, check the key and model access. For 429, check quota and request rate. If only large cards time out, select fewer books.',
            ],
            [
                'How do I pause or resume a deep review?',
                'Pause waits for the current request. To resume, keep the same sources, rules, connection, model and report language. The saved card, lorebooks and background settings must still match. Confirm a new budget for each attempt. A request interrupted before a receipt arrived may be billed again.',
            ],
            [
                'Can I close the panel?',
                'This browser saves the latest deep review progress, verdicts and notes for your account for 7 days. Reopen the same address and confirm the budget to resume. Completing, discarding or starting another deep review clears the checkpoint, as does clearing site data. Quick and full scans do not save checkpoints.',
            ],
            [
                'Can I retry just one step?',
                'Review pending items only skips verified items. Resume deep review to fill missing entries or labels. With a complete verdict and saved notes, you can generate a missing guide separately. Closing stops in-flight requests but keeps saved progress.',
            ],
            [
                'Why did the scan retry?',
                'After a brief outage, Quick scan can retry if the original sample fits its second request. Deep review can retry twice and keeps verified entries in the current report. Full scan sends only once. Retries may cost extra. Check the request count under scope and usage.',
            ],
            [
                'Why did follow-ups stop?',
                'Deep review stops on an explicit refusal or after two consecutive follow-ups with no new verified evidence. Check which entries are missing. Timed-out requests may still incur charges. Starting again repeats the initial review.',
            ],
            [
                'The scan missed a route',
                'Check whether another lorebook contains the event. If all sources are selected, try Full scan or Deep review.',
            ],
            [
                'A rejected advance was flagged',
                'Add an exception to the relevant tag, such as “A one-sided advance that the character clearly rejects does not count as flirting.”',
            ],
        ],
    },
};
