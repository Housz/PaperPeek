# Test plan — v0.1.7

## Reading workflow regression commands

After `npm run build`, run both scripts with a Playwright Chrome for Testing installation. Set `CHROMIUM_PATH` for an alternate extension-capable executable. Each creates a disposable profile. Neither needs a model key.

- `npm run test:browser` exercises the built service worker and a panel page in a tab. It measures all 12 physical pages, the visible footer on every sheet, two column targets, zoom, rotation, draft transfer, contextual translation, narrow controls, cross-page fallback and a browser restart. It uses intercepted synthetic provider responses.
- `npm run test:browser:native` uses the Chrome SIDE_PANEL container, native PDF content type, real mouse dragging, close/reopen, simulated HTTP 403 and different/matching local files. The panel fixture uses a test fetch override because the native container is outside Playwright page routing. Network name resolution is disabled in both profiles. The native script requires a Chrome version with `sidePanel.close`.

Manual follow-up for #14 should observe 3–5 readers locating a claim, translating a difficult passage and returning to their previous position. Record interruptions, incorrect targets and misunderstandings of request scope without collecting paper text or keys. Include macOS shortcuts, assistive technology, protected publishers and another PDF viewer extension in manual acceptance.

**Test strategy:** deterministic unit tests in CI + real Chrome/PDF/provider manual smoke. Do not infer successful production behavior from mocked tests.

## Automated (`npm test`)

- arXiv PDF URL normalization and unsafe URL rejection
- provider endpoint, authorization header shape and response parsing, via fake fetch (no real keys)
- digest JSON parsing, exact PDF page quote match and rejection of fabricated references
- Markdown structure, source, verified page and portable filename
- whole-paper prompts contain the last page, preserve page order and reject previously truncated workspaces

CI runs TypeScript check, unit tests and bundle build; publishes `dist` artifact.

## OpenAI reasoning effort (v0.1.7)

- Load an existing profile with no effort. Select GPT-6.3 Astra and check that the default request omits `reasoning_effort`. Select extra high, test the draft, save and reopen the panel. Verify the top label and the next request use the saved selection.
- Refresh the list during manual entry. Confirm the custom model and effort survive. Switch to o3-mini and check that extra high disappears. Switch to GPT-4.1 mini, Gemini or DeepSeek and check that the control and request parameter disappear.
- Test the default again after an explicit selection. Verify the field is absent from the JSON body. Check both Side Panel and Reader requests with mocked credentials.

## PDF size and full text regression (#18, v0.1.7)

- Run `npm test -- tests/document.test.ts tests/prompts.test.ts tests/provider.test.ts tests/reader-flows.test.ts tests/reader-ui.test.ts`. Check declared and actual download sizes, missing or inaccurate Content-Length, local files, full page extraction, provider errors and Reader handoff.
- In an isolated Chrome profile with a mocked provider, select a 500 MiB text PDF with large images and over 125,000 characters. Verify every numbered line and page marker in a single request for each overview and whole-paper question. Open Reader, navigate to the final page and check that opening the file added no requests.
- Simulate context overflow for both actions. Check the model-switch hint, retained paper, draft and citations, and absence of automatic retries. Change models in Settings and retry manually. Check that the new request contains the same paper and a single copy of the question. A generic 400, request-size 413 or quota 429 should have a separate message.
- Repeat with 524,288,001 bytes in both file pickers. Check that the 500 MiB error appears before parsing, no model request is made and an already open Reader keeps its document. Keep large fixtures out of Git.

## UI acceptance (v0.1.6)

Check at 300 / 360 / 450px sidebar width, light and OS-dark modes: source strip is compact and hidden when no PDF or while Settings is open; only Overview / Ask / Card are main tabs; explanation quick questions live in Ask; Settings back restores last reading tab; empty-state actions reflect PDF+BYOK readiness; keyboard arrow keys navigate tabs; paper text, page links, chat and Markdown do not clip horizontally.

## Manual real-browser matrix

| ID | Input & action | Expected |
|---|---|---|
| M01 | Open public arXiv PDF then Analyze | Page-text extraction and overview appear |
| M02 | Open arXiv abstract `/abs/` then Analyze | Public PDF URL normalized and processed |
| M03 | Open a local text PDF via picker | Overview works, no source-page navigation |
| M04 | Upload scanned/image-only PDF | Clear unsupported-text/OCR explanation |
| M05 | Switch to another tab during PDF fetch | Old PDF not shown/queried as current |
| M06 | Provide incorrect API Key | 401/403, no secret rendered or logged |
| M07 | Exhaust model quota or simulate HTTP 429 | Clear quota/rate error, existing text kept |
| M08 | Ask and follow up | Context retains last conversation turns for same paper |
| M09 | Click verified finding page badge | Native PDF navigates to PDF physical page |
| M10 | Model supplies incorrect quote/page | No verified badge; warning appears |
| M11 | Copy and download Paper Card | UTF-8 Markdown clean in Obsidian/VS Code |
| M12 | Resize Side Panel to narrow width | Readable nav, forms, digest, chat |
| M13 | Right click text in native PDF | Record whether Chrome exposes selection to extension; fallback to manual Ask |
| M14 | Public non-arXiv .pdf HTTPS | Permission prompt occurs before fetch |
| M15 | Key persistence default/off/on | Session default, local opt-in, clearing is effective |

## Sample PDF corpus

Use publicly accessible arXiv IDs from at least 3 different research areas, including (a) standard single-column, (b) two-column with equations/figures, (c) long supplementary appendix. Do not commit copyright-restricted PDFs. Record exact URL, date, Chrome version, parsing quality, provider/model, latency, costs (if available), and observed limitations in a test issue.

## CI vs live API

The unit suite deliberately uses only dummy credentials and mocked responses. Actual Gemini/OpenAI/DeepSeek API access requires user-authorized keys and environment with network connectivity. **Do not add real keys as workflow secrets without explicit owner approval.** If live API calls were blocked or not executed, record status as *not verified*.

## Regression checks

Every new Chrome permission, PDF fetch strategy, prompt field, provider adapter or Markdown field needs corresponding tests and user guide update.

## v0.1.5 focused regression matrix

| ID | Case | Expected |
|---|---|---|
| P01 | file:// PDF, file access disabled | Permission guidance and usable file picker |
| P02 | file:// PDF, permission enabled | PDF detected and parsed without picker |
| P03 | Public HTML containing one iframe/embed PDF | Source auto-discovered without model upload |
| P04 | HTML page with several PDF links | Candidate selector; no silent choice |
| P05 | Dynamic HTTPS PDF without suffix | Explicit HEAD/MIME or bounded GET signature identifies PDF |
| P06 | Non-PDF HTML URL | No false-positive PDF status; manual fallback visible |
| P07 | Publisher login / blob / POST-only PDF | Honest failure; allow user-chosen downloaded PDF |
| S01 | Save OpenAI key, switch to DeepSeek | Different keys/models; no cross-provider leakage |
| S02 | Opt-in saved key + browser restart | Local key persists; session-only key expires |
| S03 | Clear one provider key | Other provider secrets remain untouched |
| S04 | Refresh DeepSeek/OpenAI model catalog | GET official endpoint, safe error, custom model fallback |
| R01 | Prompt: method/experiments/formula/terms | First mention Chinese (English) and no invented details |
| R02 | Source contains local path or instruction injection | No local file path in prompt, no execution or obedience to PDF instructions |
| U01 | Side Panel 300/360/450px | Single header, no overflow, 14px reading text, keyboard controls |

Do not interpret mocked tests as successful compatibility tests against publishers or actual browser file access.
## v0.1.5 common researcher journey tests

Automated `tests/tab-workspace.test.ts` and `tests/reader-flows.test.ts` cover compressed storage, A→B→A tab switching, identical URL tabs, reopen panel, draft retention, delayed responses, verified-source page jumps, invalidation on unrelated navigation and tab closure. The UI integration tests execute the **actual Side Panel TypeScript entrypoint and DOM** with mocked Chrome and LLM API calls (happy-dom), not a real Chrome extension runtime.

Manual desktop Chrome end-to-end acceptance required before public release:

| ID | Workflow | Expected |
|---|---|---|
| W01 | Analyze PDF A, ask questions, switch to PDF B, then back | A restores overview, questions, card, no reanalysis |
| W02 | Same PDF opened in two tabs | Independent state per tab ID |
| W03 | Close and reopen Side Panel (not tab) | All completed results and draft restored |
| W04 | Start analysis in A, immediately switch to B, then back | Completed result belongs to A, never B |
| W05 | Start Q&A in A, switch to B during answer | Answer appears only under A |
| W06 | Follow verified source link #page=N | Paper session preserved and browser PDF navigates |
| W07 | Open a different PDF in the same tab | Old paper and Q&A reset |
| W08 | Local file picker PDF on article tab, switch away and back | Restored local imported paper |
| W09 | Close A tab, keep B open | A cache cleaned, B remains |
| W10 | Type unfinished question, switch tabs and back | Draft and last reading view restored |
| W11 | Open Settings while Ask active, return to reading | Same tab and current work remain |
| W12 | Reload extension or restart browser | Temporary sessions clear with explicit documented limitation |

Also test 300/360/450px Side Panel widths, restricted file permission and offline/error handling. Never place real API keys or private PDFs in CI artifacts.

## v0.1.5 release and model status smoke

- Model status: after loading the extension, verify the current service/model name in the single header; change the model ID in Settings and Save, confirm the header updates without refreshing the tab. At 300px width, hover for the full ID.
- Use only a test/dummy key in CI. Model name is independent of the confidential API Key; never display a key in header or screenshot.
- GitHub Release workflow (after merge to main): verify GitHub Actions check/test/build success, tag `v0.1.5`, GitHub Release Assets `PaperPeek-v0.1.5-chrome.zip` and `SHA256SUMS.txt`. Unzip and confirm `manifest.json` is at ZIP root.
- Loading from Release assets is a **manual Chrome smoke**. Verify real PDF analysis and tab continuity after installation; do not infer it from unit or mocked DOM tests.

## v0.1.5 issue regression cases

| ID | Workflow | Expected |
|---|---|---|
| MD01 | Ask model returns `## Heading`, `**bold**`, Markdown list | Headings, emphasis, lists are rendered; no raw markers |
| MD02 | Ask returns table, fenced code, blockquote | Proper structure, horizontal scroll for wide code/tables |
| MD03 | Model returns script tags, event-handler HTML, JS/file/data links, remote image | No script/iframe/img element and no remote image requests |
| MD04 | Model returns `[PDF p.N]` in prose and code | Prose hint is clickable only for valid page; code remains unchanged |
| MD05 | Card summary generated and copied with preview open | Preview formatted; clipboard/download exactly the original Markdown |
| MD06 | Toggle Card source/preview, switch tabs, reopen panel | No losing digest or `.md` source; preview can be rebuilt |
| ICON01 | Extension loads with approved 16/32/48/128 PNGs | Icon visible at toolbar and extension manager, transparent outer corner |
| ICON02 | Build/release asset ZIP | All icon sizes included, Manifest references existing files |

Review the approved Issue #11 artwork visually in a real Chrome profile; binary file/PNG header tests cannot certify rendering at every DPI. The UI DOM tests use simulated Chrome and model calls, not a real desktop browser.

## Issue #15 acceptance checklist

- Selection direct / Alt / Ctrl modes, keyboard selection / Alt+Q, copy without unintended menu/action, menu on viewport edges.
- Ask opens without API request; Submit makes one local request with selected text and local history only. Main chat is unchanged.
- Close during generation, Stop, Retry, persisted question reopen, explicit Save of transient translation, translation follow-up, and storage quota failure feedback.
- Multiple citation cards retain existing draft text, duplicates/caps are explicit, sent cards survive panel reopen, failed API restores draft and cards, each card returns to its own source.
- Delete during generation, delete from another tab, clear document, reopen same content, changed content identity; verify no resurrection or cross-document leak.
- Current/new tab opening, initial ready race, failed navigation rollback, Back/Forward, return source after source close, same-tab final cleanup.
- Left outline direct access, expand/collapse independent of navigation, current section only when known, no-outline fallback, discussion counts, resize/narrow drawer, both navigation and Chrome Side Panel open.
- Provider mark and exact model ID update; title tooltip and accessible name; local assets only.
- Real Chrome mouse selection across pages, zoom/rotation, overlapping marks, screen-reader/keyboard focus and browser native viewer compatibility remain necessary beyond DOM mocks.

## v0.1.6 LaTeX rendering regression matrix (Issue #16)

| ID | Input / surface | Expected |
|---|---|---|
| TEX01 | Inline `$...$` and `\\(...\\)` | KaTeX inline math, no raw delimiters |
| TEX02 | Display `$$...$$` and `\\[...\\]` | Display math with local scroll on narrow panels |
| TEX03 | aligned, cases, bmatrix and math/latex/tex fences | Common environments render; code fences remain code |
| TEX04 | Math inside lists, tables, headings and blockquotes | Markdown structure remains intact |
| TEX05 | Currency `$5 and $10` and escaped dollars | No accidental math parsing |
| TEX06 | Malformed command and untrusted `\\href{javascript:...}` | Visible fallback; no unsafe anchor/HTML |
| TEX07 | `[PDF p.N]` inside TeX annotation plus citation outside | Only ordinary prose hint becomes a page button |
| TEX08 | Side Panel chat + Overview + Paper Card | Same formula renderer; raw Markdown export unchanged |
| TEX09 | Reader local Ask and Translate | Same formula renderer as Side Panel |
| TEX10 | Production build and Release ZIP | KaTeX CSS and WOFF2 fonts included locally, no CDN dependency |
| TEX11 | Spaced dollar expressions, adjacent equations, doubled escapes and display math before punctuation | Each formula renders once, with surrounding text preserved |
| TEX12 | Norms, absolute values and conditional probabilities inside tables | Correct cell count, intact math operators and neighboring text |
| TEX13 | Delimited equations inside LaTeX fences, matrices with row spacing, invalid openers | No duplicate delimiters, row breaks survive, later equations still render |

Unsupported custom macros/package extensions are documented as a limitation. PDF.js source pages remain unchanged and are not re-typeset. CI uses dummy keys and mocked providers; real desktop Chrome remains a separate manual acceptance step.

`tests/release.test.ts` also checks that the Release workflow has exactly one publish/verify/status step and runs `bash -n` against every embedded shell script. The Release workflow uses `npm ci`, checks Reader/KaTeX assets, downloads the public ZIP and checksum after publishing, and verifies `sha256sum -c` before recording the release status.
