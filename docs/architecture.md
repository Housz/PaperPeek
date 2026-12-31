# PaperPeek technical architecture — v0.1.7

**Status:** code implemented, real website compatibility still under manual verification.

## System

```mermaid
flowchart TD
    Tab[Active Chrome tab: HTTPS, arXiv, file://] --> URL[URL recognition]
    Tab --> DOM[On-demand accessible HTML PDF link/iframe scan]
    DOM --> Choose{One or many?}
    Choose --> Source[Chosen PDF URL]
    URL --> Source
    Tab --> Probe[Explicit Detect: HEAD MIME / small Range GET signature]
    Probe --> Source
    File[Explicit local file picker] --> Parse[PDF.js in trusted Side Panel]
    Source --> Permission[Host / file permission gates]
    Permission --> Fetch[PDF download up to 500 MiB]
    Fetch --> Parse
    Parse --> Paper[Transient page-indexed document]
    Paper --> Prompt[Versioned scholarly prompts]
    Settings[Per-provider BYOK profile] --> Catalog[Official models list / custom ID]
    Catalog --> Provider[OpenAI / DeepSeek / Gemini adapter]
    Prompt --> Provider
    Provider --> Digest[Structured JSON digest / Q&A]
    Digest --> Verify[Quote/page literal verification]
    Verify --> Overview[Overview + source page link]
    Verify --> MD[Deterministic Markdown card]
```

## Source access / privacy boundary

`lib/urls.ts`: direct URL/source heuristics and safe scheme gates. `lib/detection.ts`: inject-able self-contained HTML discovery function, candidate normalization, MIME+bounded signature probe. `main.ts`: tab/source choice/permission state, explicit user actions and PDF lifecycle. `document.ts`: bounded fetch and PDF.js text extraction; parsing may not preserve complex reading order.

- URL and HTML discovery are **not LLM uploads**.
- Explicit Detect may request access to the current website and send HEAD / Range GET only to that site. Analyze fetches the selected PDF in full. Source protocol restricted to HTTPS or an explicitly authorized local file.
- File reading requires Chrome's file URL access toggle; no local path in prompt/export.
- Unknown/protected embedded PDF, POST-only response, blob URL and SSO may be impossible to re-fetch without viewer takeover; do not falsely claim otherwise.
- Avoid broad `webRequest` observation and auto-discovery of every browsed site in the background. Chrome 151+ MIME Handler remains a separately approved future option.

## Model/settings

`lib/provider.ts` calls official fixed HTTPS API endpoints. `GET /models` for OpenAI/DeepSeek returns candidate model IDs; OpenAI uses a heuristic to hide obviously non-chat models but catalog membership does **not** guarantee Chat Completions compatibility. Selected model ID is sent in each generation request. For Gemini the existing manual model ID route is unchanged.

`lib/storage.ts` stores a v2 selected provider + independent per-provider model/persist preferences in Chrome local storage. Keys are in per-provider session storage by default; the optional persisted map is local-only. One-time migration reads old `paperpeek.settings` and old key for **that provider only**, then deletes legacy entries. Clear-key operates per provider. No backend or PaperPeek account.

`lib/reasoning.ts` lists supported OpenAI Chat Completions models and levels, including dated snapshots. The optional `reasoningEffort` belongs to the provider's saved model profile. Existing profiles use the model default. The storage and request layers validate the choice independently. The adapter omits `reasoning_effort` for the default, unsupported IDs or levels, and other providers. Review the [OpenAI reasoning guide](https://developers.openai.com/api/docs/guides/reasoning) when updating this list.

## Scientific prompts and data

`lib/prompts.ts`: versioned first-party prompt registry, shared bilingual terminology + source fidelity instructions, structured overview, bounded-history Q&A. The paper appears as explicitly marked **untrusted input**. Local file paths are omitted. `lib/digest.ts` only verifies an exact normalized quote on a claimed physical PDF page; semantic correctness still requires researcher review. `lib/markdown.ts` exports the same digest to a portable MD.

**Whole-paper input (#18)** The extension accepts files up to 500 MiB and fingerprints the full file. PDF.js extracts text through the last page. Each overview or Side Panel question includes all extractable text and physical page markers in a single request. Reader selection discussions and translations keep their narrower scope. Large files can require substantially more memory than their file size.

The provider determines whether the prompt fits. The adapter recognizes context errors from codes and messages and shows a fixed, safe model-switch hint. A generic HTTP 413 indicates an oversized request. There is no local token estimate, automatic retry, chunking or partial submission. Generation keeps its 90s timeout.

## UI / modules

- `sidepanel.html` and `src/styles.css` define a single compact source+action header; Overview/Ask/Card tab views.
- `src/main.ts` owns DOM + ephemeral paper/chat state and selected-source navigation.
- `src/background.ts` opens Side Panel and optionally passes context-menu text through session storage.
- `src/types.ts` supplies provider, paper and digest types.

See [Design System](design-system.md), [PDF support](pdf-support.md), [Prompt library](prompts.md), [Security](security.md) and [Testing](testing.md).

## Change contract

Changes to source discovery must update tests for file scheme, dynamic URLs, multi-PDF candidates and permissions. Changes to provider model lists must update tests and model compatibility caveats. Changes to prompt templates should bump `PROMPT_LIBRARY_VERSION` and be evaluated with human-reviewed papers, not just structural tests.

## Tab-scoped workspace and lifecycle (v0.1.4)

The previous version kept `paper`, `digest` and `conversation` in a single side-panel instance and cleared them on `tabs.onActivated`. PaperPeek now stores one `TabWorkspace` per Chrome tab ID in `src/lib/tab-workspace.ts`, backed by `chrome.storage.session`.

- Each workspace contains selected PDF source, page-indexed extracted text, digest, full conversation, unsent draft and last Overview/Ask/Card view. Markdown is deterministically regenerated from Paper + Digest.
- The active Side Panel captures the outgoing tab before restoring another. Cached workspace identity is checked against the current tab URL, permitting same PDF fragment and arXiv abstract-to-PDF navigation.
- Completed model results are bound by originating tab ID and Paper ID; updates mutate the original cache **before** awaiting storage, preventing a late tab switch from overwriting the result. Closed tabs reject late updates.
- Per-tab writes are serialized; gzip compression reduces PDF text's memory cost under the 10 MiB Chrome session quota.
- Service Worker and Side Panel use `tabs.onRemoved` cleanup. Workspace records contain no API keys or raw PDF bytes.
- Session storage is cleared on browser restart, extension update/reload and uninstall. It is an ephemeral reading state, **not** a persistent paper archive.
- Work in progress while Side Panel itself closes is not guaranteed to finish. Data already checkpointed remains available for retry.

See [tab sessions](tab-sessions.md) and [verification](verification.md).

## Markdown presentation (v0.1.5)

`src/lib/markdown-view.ts` is the single local Markdown rendering boundary for untrusted model explanations and the Paper Card preview. It uses `markdown-it` (HTML disabled, executable/unsupported links rejected, remote images disabled) and DOMParser. `renderChat()` renders assistant messages with this boundary and then transforms safe plain-text `[PDF p.N]` hints into unverified navigation buttons. Paper Card uses the existing deterministic Markdown string for copy/download and shows a separate preview DOM; no double model invocation.

Issue #11 icons live in `public/icons/` and are copied by Vite into `dist/icons/`, referenced from Manifest V3 `icons` and `action.default_icon`. CI and Release enforce the presence of each size.

## Reading Loop development (#14)

See [Reading Loop](reading-loop.md) and [the local discussions decision](decisions/0003-local-reading-discussions.md). The Side Panel parses the chosen PDF and hashes the original bytes. Background binds a random reading session and synthetic workspace ID to the source and Reader tabs. The document fingerprint detects changed bytes at the same URL. Source navigation detaches the old session while preserving its open Reader. Closing the last associated tab removes transient state.

Reader fetches authorized sources without cookies. For manually selected files, the live panel keeps up to three temporary extension-owned object URLs. Only the registered Reader for the matching document receives the URL. Neither the URL nor the bytes enter extension storage. Eviction or panel closure releases the reference. If unavailable, the user can reselect the same file. Reader verifies the full PDF fingerprint before rendering or navigation. PDF.js canvas and text layers render near the viewport. Search and outline never contact AI. Ambiguous or geometry-incomplete anchors fall back to a physical page.

Reader startup consumes an initial anchor once. A live Reader acknowledges each jump directly, including a jump queued while PDF.js is loading. Reload restores the saved position. Range geometry uses UTF-16 offsets and normalized quote matching with two-sided context. Navigation clears temporary highlights independently of saved markers.

Background checks selection messages against the registered Reader tab, session and document. Explicit transfer of one local turn sends editable `draftText` separately from the original selection. The Side Panel claims requests by ID and appends them to the originating workspace. Only explicit translation can include neighboring excerpts. See [the prompt contract](prompts.md).

## Shared LaTeX/Markdown presentation (v0.1.6, Issue #16)

`src/lib/markdown-view.ts` is the single presentation boundary for untrusted Markdown and math. `src/lib/markdown-math.ts` protects math pipes before Markdown table splitting, pairs individual delimiters and normalizes math fences for the KaTeX renderer supplied by `@mdit/plugin-katex`. These changes apply to preview tokens only. KaTeX JS, CSS and WOFF2 fonts are bundled locally by Vite. No external CDN or math network service is used.

Render paths:
- Side Panel AI chat messages (both user and assistant);
- structured Overview strings and list entries (including findings);
- Paper Card preview (raw `toMarkdown()` string remains the export source);
- Reader local Ask/Translate discussion messages.

Original PDF selection quotes and PDF page text remain literal/original; KaTeX does not transform the source document. `attachPdfPageHints()` skips KaTeX/MathML nodes to avoid turning formula annotations into navigation controls.

The renderer uses `trust: false`, `throwOnError: false`, `maxExpand: 500`, and `maxSize: 20`. Raw HTML remains disabled in markdown-it, remote images remain disabled, and only HTTP(S) Markdown links are allowed. KaTeX font assets are emitted as local Vite assets and must be present in the unpacked build and Release ZIP.
