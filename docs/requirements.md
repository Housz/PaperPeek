# Requirements / PRD — PaperPeek v0.1.7

**Status:** accepted initial scope. **Owner:** repository maintainer. **Last updated:** 2026-11-02. Change with a PR when behavior changes.

## Product statement

PaperPeek helps a scientist decide **whether to read** the PDF, understand research logic, check key claims against source pages and preserve a **compact Markdown paper card**. It is a reading companion, not a bibliography manager.

## Audience and jobs

| Job | Expected outcome |
|---|---|
| Screen unfamiliar research | Explain research question, mechanism, evidence, limitations without reading every page |
| Understand methods | Clear explanation of mechanism and experiments; Q&A about selected parts |
| Verify claims | Click validated page citation; avoid unsupported confidence claims |
| Reuse findings | Copy/download concise stable Markdown that future humans and AI can parse |

## Version boundaries

**IN:** One current text-based PDF, public arXiv plus accessible HTTPS and local file sources, local PDF fallback, BYOK Gemini/OpenAI/DeepSeek, summary, Q&A, preset explanations, verified digest page references, page navigation, Markdown export.

**OUT:** Multi-paper research, permanent archive, Obsidian/Zotero/GitHub connection, profile/login/backend, scanning/OCR, automatic source discovery, precise text highlighting, annotated PDF, region screenshot, chart detection, automated novelty/quality ratings.

## User stories and acceptance

- **P0 PDF:** Given an accessible `arxiv.org/pdf/...` or `arxiv.org/abs/...` tab, clicking Analyze fetches and extracts visible text by PDF page. If parsing fails, show an error and offer local selection. PaperPeek v0.1.7 (#18) accepts up to 500 MiB (524,288,000 bytes) inclusive for all PDF sources and rejects larger files and textless scans.
- **P0 BYOK:** A new user selects provider, model ID and key and tests the connection. No key is present in source or CI. Default key persistence is session-only; opt-in local persistence is plainly disclosed.
- **P0 Overview:** After analysis, show TL;DR, research question, method, findings, limitations and keywords in concise Chinese. Separate author claims from verified findings in prompt; never give unsupported numeric paper scores.
- **P0 Source:** A finding's clickable verified citation only exists if the quoted snippet matches the claimed PDF page. Otherwise visibly label source position unverified. PDF navigation is page-level in Chrome's native viewer.
- **P0 Ask:** User can ask a free-form question, see answer and retain recent conversational context. The answer should state uncertainty when source is insufficient. Preset prompts are lightweight quick rows in Ask (not a separate Explain tab). Chat page labels are navigational *hints*, not verified evidence.
- **P0 Markdown:** Overview yields deterministic Markdown with title, author if available, URL, TL;DR, problem, approach, findings, limitations and keywords. Support copy and UTF-8 download. Do NOT dump transcript into the card.
- **P1 selection:** Context menu may relay selected text to Ask if supported by the current PDF viewer; lack of selection support must not break the main workflow.
- **State isolation:** Switching active tab resets current paper memory and does not leak previous paper into new requests. No long-term document database.
- **Error handling:** Provider 401/403/429 and request timeout have safe, comprehensible errors; do not expose secret values.

## Non-functional requirements

- Readable at 300–450px sidebar widths; keyboard focus visible.
- Model / PDF source text rendered as plain text, not executable HTML.
- Source PDF and prompt not sent before deliberate user action.
- No requests to developer-operated services or analytics destinations.
- Overview and each whole-paper question include every extracted page in a single request. On provider-reported context overflow, keep the paper and draft, prompt the user to choose a longer-context model and wait for manual retry. Handle network failures, unsupported PDFs and model mismatches separately.
- Docs and tests maintained in same PR as feature changes.

## Unresolved usability questions

How many pages in a typical discipline? Should digest be auto-generated on PDF load or via a second click? Should users prefer a native PDF alongside Side Panel or a replacement viewer? Gather manual test evidence before redesign.

## Success signals

Time to initial paper decision; answer correctness audited against PDF; ratio of verified digest evidence; public PDF load success; Markdown reuse without edits. Do not report invented benchmark scores.

## v0.1.6 acceptance additions

- Current file:///...pdf is recognized; without file permission, show access instructions instead of silently failing; manual picker still works.
- One-header source controls are always available: detect, upload, analyze and settings; no second document toolbar.
- HTML page PDF link/embed sources become candidates; on multiple candidates require user selection. Explicit detect can HEAD and bounded signature probe URL without .pdf extension.
- Provider-specific model and key settings survive provider switches; local key persistence is explicit, per provider, and reversible.
- GET official OpenAI/DeepSeek model catalog and custom ID fallback; model ID affects actual request, so show a test-generation action.
- Versioned six-preset scientific prompt library; concise Overview requires Chinese (English) first mention and evidence/claims distinction.
- Do not claim authenticated/blob/POST-only sources or real publisher compatibility until manually verified.

## v0.1.6 acceptance — tab-scoped continuity

- Switching A → B → A restores A's PDF, overview, chat and unsent question draft without another PDF parse or API call.
- Same PDF open in two different Chrome tabs produces two **independent** workspaces.
- Closing and reopening the global Side Panel restores the active tab's completed work in the same browser session.
- An in-flight request started in A may finish while B is visible; its response must be cached under A and never shown under B.
- Citation navigation (PDF #page fragment) and arXiv abstract-to-matching-PDF transition keep the current paper session.
- Navigating the *same tab* to a different document clears the old document and starts a fresh workspace.
- Closing a tab deletes only that tab's cached research state; browser restart or extension reload clears ephemeral session state by design.
- UI gear icon must be visually distinguishable from the OS light/dark appearance switch.

## v0.1.6 acceptance — Issues #7 and #11

- AI answers render Markdown headings, emphasis, lists, quotations, tables and code blocks as typeset content, rather than raw `##` and `**` syntax.
- All LLM and PDF text remains untrusted. Raw HTML/JS from model responses must never become executable DOM; non-HTTP(S) links and auto-loaded external images are prohibited.
- Model-suggested `[PDF p.N]` citations remain navigable where in range but visibly labeled as unverified hints. Code examples containing citation syntax must stay code.
- Paper Card defaults to rendered preview and offers a raw-source toggle. Copy/download still exports the original deterministic `.md` with no HTML transformation.
- Chrome toolbar/action and extension icons come from the approved Issue #11 transparent PNG files at 16, 32, 48 and 128 px. No substitute logo or unnecessary decorative UI.
- CI/Release must verify the Manifest icon mappings and existence of all four PNG files in the ZIP before publication.


## Issue #14 branch extension

The owner subsequently authorized Reading Loop implementation: optional full-tab Reader, verified source navigation and return, explicit selection Ask/Translate in the existing Side Panel. This supersedes the original no-viewer boundary only for this development branch. No default MIME interception, persistent archive, OCR, backend, or release. See the issue and `reading-loop.md` for acceptance, including pending actual browser and human observations.

## Development acceptance for Issues #8, #9, #14 and #15

Follow [ADR 0003](decisions/0003-local-reading-discussions.md) for local discussions and [the Reader workflow](user-guide.md#reader-workflow) for opt-in contextual translation and explicit transfer of one turn. A verified quote requires a matching session, PDF fingerprint, physical page, unique text and reliable geometry. Reader reuse must preserve the latest position on refresh. A model page hint never receives a quote highlight. See [verification](verification.md) for the tested scope.

## v0.1.6 acceptance — Issue #16 LaTeX rendering

- All model-generated Markdown outputs (Side Panel chat, Reader local Ask/Translate, Overview fields, Paper Card preview) render common inline/display LaTeX through the same shared local renderer.
- Support dollar and parenthesis inline delimiters, double-dollar and bracket display delimiters, common aligned/cases/matrix environments, and math/latex/tex fenced blocks.
- Formulas in lists, tables and blockquotes preserve Markdown structure. Wide display equations scroll locally and never widen the Side Panel.
- Currency and escaped dollar text do not trigger false formulas; ordinary code fences remain code.
- Malformed/unsupported TeX cannot crash the message. Unsafe TeX HTML/URL commands remain inert.
- Citation page hints never operate inside KaTeX HTML/MathML.
- Original Markdown/LaTeX source, storage, copy and download remain unchanged by typesetting.
- PDF source pages and selected PDF text are not re-typeset; original PDF rendering remains authoritative.
- CSS/fonts are local in the Chrome package; no CDN or runtime network dependency.
