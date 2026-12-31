# Changelog

All notable changes are recorded here. Versions follow semantic versioning for MVP milestones.

## [Unreleased]

## [0.1.7] - 2026-12-31

- [#8](https://github.com/Housz/PaperPeek/issues/8) and [#14](https://github.com/Housz/PaperPeek/issues/14) fix stale jumps after Reader reload, misleading highlights, Unicode quote offsets and a race when opening the shared reading workspace.
- [#9](https://github.com/Housz/PaperPeek/issues/9) adds optional nearby text to Reader translation, either on the first request in Reading Settings or once via 结合邻文重译. Prompt library 1.2.0.
- [#15](https://github.com/Housz/PaperPeek/issues/15) keeps selection controls on screen and lets the reader append a chosen local turn and its PDF citation to the main draft.

- Fix LaTeX in the Side Panel and Reader when delimiters have extra spaces or escaping, display equations share a line with text or citations, and table cells contain norms or absolute values. Preserve the original Markdown for export.
- Choose reasoning effort in Settings for supported OpenAI models. The default leaves the request unchanged. The header shows an explicit choice after saving.
- [#18](https://github.com/Housz/PaperPeek/issues/18) raises the PDF file limit from 25 to 500 MiB for downloads, local selection and Reader. Overview and each whole-paper question now send all extractable pages in one request, removing the 125,000-character cutoff (prompt library 1.1.1).
- When the provider reports a context overflow, the Side Panel suggests switching models and keeps the paper and question available for manual retry.
- The Side Panel shares a temporary file URL with the registered Reader so a large local PDF can open without a Base64 copy in extension messages.

## [0.1.6] - 2026-12-17

### Added
- Ship the Issue #14 / #15 Reading Loop baseline: opt-in PDF.js Reader with page navigation, fit/zoom, search, outline, rotation, selectable text, internal links and return-to-reading-position.
- Add fingerprinted document identity and source/Reader shared reading sessions, with exact-quote, page-only and explicit failure navigation states.
- Add local selection Ask/Translate, saved per-document discussions, Cite-to-main-draft, multi-citation cards, discussion markers, left Outline/Discussions navigation and current-tab/new-tab Reader modes.
- Preserve the native Chrome PDF workflow by default; the enhanced Reader is opt-in and does not globally intercept PDF MIME handling.
- Show the provider mark and configured model ID in the compact AI header.
- Bundle KaTeX 0.19.1 and `@mdit/plugin-katex` 1.2.1 locally; support inline/display dollar and bracket delimiters, aligned/cases/matrix environments and math/LaTeX/TeX fences.
- Use local KaTeX CSS/fonts with responsive horizontal scrolling for wide display equations in narrow Side Panel and Reader discussions.
- Standardize formula output guidance in overview, Q&A and contextual translation prompts; prompt library version 1.1.0.

### Fixed
- **[#16](https://github.com/Housz/PaperPeek/issues/16):** Render common LaTeX formulas in all AI-generated Markdown surfaces rather than exposing raw formula delimiters/source.
- Share one KaTeX-enabled Markdown renderer across Side Panel chat, Reader local Ask/Translate, structured Overview fields and Paper Card preview.
- Preserve PDF page navigation hints outside rendered math; ignore MathML/KaTeX nodes so citation-like text inside formulas cannot become false page links.
- Keep Markdown source, copy and `.md` download unchanged; formula typesetting is presentation-only.
- Bound macro expansion and formula size; disable trusted TeX HTML/URL commands and keep malformed formula fallback visible.

### Quality and delivery
- Add regression coverage for inline/display syntax, standalone environments, fences, tables/lists, currency text, code blocks, unsafe TeX, citation hints, Side Panel overview/chat/Card and Reader local Ask/Translate.
- Verify local KaTeX stylesheet and WOFF2 font assets in the extension build and Release ZIP.
- Validate embedded Release workflow shell scripts, prevent duplicate publish steps, use locked dependency installation, and verify the downloaded ZIP against its SHA-256 checksum.
- Keep the original PDF page unchanged; KaTeX only typesets AI-generated or user-authored Markdown, never the source PDF.

### Limits
- KaTeX covers common LaTeX, not every package-specific macro or custom preamble.
- Real desktop Chrome Reader/native Side Panel, publisher compatibility, live-provider and human usability acceptance remain separate manual checks; mocked CI does not imply these passed.

## [0.1.5] - 2026-11-07

### Fixed
- **[#7](https://github.com/Housz/PaperPeek/issues/7):** Render model responses using a locally bundled Markdown parser. Support headings, bold, lists, tables, blockquotes and fenced code instead of displaying raw Markdown markers.
- Show Paper Card as formatted Markdown by default; provide a "查看源码" toggle while keeping copy/download of the original Markdown byte-for-byte unchanged.
- Preserve clickable, explicitly unverified PDF page hints in formatted model responses; prevent markup in code blocks from becoming navigation buttons.

### Changed
- **[#11](https://github.com/Housz/PaperPeek/issues/11):** Adopt the original transparent 16/32/48/128px PNG logo assets from the owner's asset branch in the Chrome Manifest V3 toolbar/default icons and install bundle.
- Enforce safe untrusted Markdown rendering: raw HTML disabled, remote images disabled, and only safe HTTP(S) links; pin patched markdown-it 15.0.3.
- Require all four PNG assets in the GitHub CI build and Release ZIP checks.

### Quality
- Markdown security/formatting, DOM interaction, icon asset/transparency and versioned GitHub Release checks.
- Existing single-PDF, BYOK and per-tab session contracts remain unchanged.

## [0.1.4] - 2026-11-04

### Fixed
- Preserve independent paper workspaces across Chrome tab switches instead of clearing the only in-memory state.
- Restore parsed paper text, research overview, Q&A, unsent draft, current reading tab and regenerated Markdown Card when reopening Side Panel.
- Keep asynchronous overview/Q&A results in the originating paper tab even if the user switches tabs while the API request is in flight.
- Keep session intact during native PDF page-fragment jumps and arXiv abstract-to-PDF navigation; reset only when a tab opens an unrelated document.
- Remove a closed tab's cached paper data using `tabs.onRemoved`, without affecting other research tabs.
- Replace the sun-like Settings glyph with an unambiguous gear.

### Delivery and model status
- Show the currently configured AI provider and model ID in the existing compact header; preserve the full ID in the tooltip on narrow Side Panels.
- Add automated **GitHub Releases** publishing from a tested `main` commit, with an installable ZIP and SHA-256 checksum. Version remains **v0.1.4**.
- Stop relying on temporary conversation file links as the recommended installation channel.

### Quality
- Add compressed per-tab Chrome `storage.session` persistence with ordered writes and 10 MiB quota awareness.
- Add per-tab lifecycle and Side Panel DOM integration tests for common researcher workflows.
- Document session boundaries, privacy controls and real-Chrome manual acceptance.

### Limits
- Workspaces are ephemeral and clear on browser restart or extension reload/update; not a paper archive.
- An in-flight model call can be cancelled if the Side Panel itself is closed; completed results are retained.
- Desktop Chrome Side Panel lifecycle still requires manual end-to-end smoke validation.

## [0.1.3] - 2026-11-03

### Added
- PDF redetection, publisher HTML PDF link/embed discovery, multiple candidate picker and manual URL fallback.
- Direct local `file://` PDF handling with Chrome file scheme permission guidance.
- On-demand HEAD MIME and bounded Range GET signature probing for extensionless public PDF URLs.
- Official OpenAI and DeepSeek model list fetching, refresh and custom ID fallback; per-provider BYOK settings and explicit local key persistence.
- Versioned scientific reading prompt library with Chinese (English) term conventions, methods, experiments, formulas, terminology and evidence presets.
- Source/model/storage/prompt/UI regression tests and detailed support/evaluation documentation.

### Changed
- Merged app and paper header into one compact row; increased reading typography and reduced UI redundancy.
- DeepSeek default fallback uses `deepseek-flash`; existing user model choices are preserved.
- Gemini adapter remains unchanged in this cycle.

### Known limits
- Signed, POST-only, cookie-protected, cross-origin embedded and `blob:` PDF sources may still require manual download/upload.
- Official model catalog membership does not guarantee Chat Completions compatibility.
- Automatic real publisher website compatibility and live model-provider calls still need user-controlled browser smoke validation.

## [0.1.2] - 2026-11-02

### Changed
- Rebuilt Side Panel as a minimal light-first reader interface with adaptive dark mode and shared semantic design tokens.
- Reduced primary navigation from five destinations to **Overview / Ask / Card**; moved explanation starter questions inside Ask.
- Moved model settings to a header utility action with a clear Back path.
- Replaced gradient cards and promotional chrome with typographic paper sections, compact controls and contextual empty states.
- Improved keyboard tab navigation, clear icon names and focus visibility.
- Added design-system and UI contract documentation and automated structure tests.

### Unchanged
- Single PDF scope, BYOK provider adapters, PDF parser, claims verification and Markdown export. Real desktop Chrome provider smoke remains required.

## [0.1.1] - 2026-11-02

### Added
- Chrome MV3 Side Panel for single research PDF reading.
- arXiv PDF/abstract URL discovery, optional HTTPS PDF permission and manual PDF fallback.
- Text extraction by PDF.js with page labels, file size/context limits and error states.
- BYOK Gemini, OpenAI and DeepSeek REST model adapters with editable model ID and connection test.
- Structured paper digest, evidence quote verification, normal Q&A and guided explanation prompts.
- Portable Markdown Paper Card with copy and download.
- Selection context menu (subject to PDF viewer compatibility), session storage, CI and project documentation.

### Known limits
- No PDF.js interactive viewer, precision selection/highlight, multimodal image crop, OCR or multi-paper features.
- Model-suggested page hints inside free-form chat are not source-verified.
- Browser-only keys are not a hardened secret store. Live model/PDF browser tests must be run by an authorized key holder.
