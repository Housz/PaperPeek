# PaperPeek user guide — v0.1.7

**Chrome 116+ · single research PDF · no PaperPeek backend.** Experimental extension; test with public materials first.

## Install from GitHub Releases (recommended)

1. Open [PaperPeek v0.1.7](https://github.com/Housz/PaperPeek/releases/tag/v0.1.7).
2. Under **Assets**, download `PaperPeek-v0.1.7-chrome.zip`. **Do not use the auto-generated GitHub Source code ZIP**, which is not the built extension.
3. Unzip into a stable local folder. The folder you select must directly contain `manifest.json`.
4. In Chrome open `chrome://extensions`, enable Developer mode → **Load unpacked** → select that folder.
5. Configure your own AI API Key in PaperPeek Settings.

Optional: download `SHA256SUMS.txt` from the same Release to verify the archive.

**Updating an existing installation:** replace files within the same unpacked directory and click Reload in `chrome://extensions`. Avoid removing the extension first, since reinstallation into a different directory can change the extension identity and local settings. Save important Markdown before Reload: completed paper sessions are intentionally temporary and may be cleared.

To build from source (developers only): Node.js 22.12+, `npm install && npm run check && npm test && npm run build`, then load the generated `dist/` folder. See [Release process](releasing.md).

## Quick start

**Whole-paper analysis (#18).** PaperPeek accepts a single PDF up to 500 MiB. With an API key configured, selecting a file in the Side Panel automatically starts analysis. Each overview or Side Panel question sends all extractable page text in one request. PDF images and binary data stay out of the model request. Long papers and books can increase the cost of every question.

If the provider reports a context overflow, open Settings, choose a model with a larger context window, save, then click Analyze or resend the question. The paper and failed question remain available. PaperPeek never shortens or splits the paper to make it fit, and never retries automatically. A separate request-size error (HTTP 413) may require a different provider.

1. Open a PDF in Chrome, or an article page that has a PDF download/link.
2. Click PaperPeek. The **single top row** contains the current source, **↻ Detect**, **choose file**, **Analyze** and Settings.
3. If no PDF was automatically recognized, click **重新检测**. The extension checks PDF links/embeds and, on a direct dynamic URL, may probe its PDF response type. Several candidates? Select the intended paper.
4. If detection is impossible, expand **无法自动识别？粘贴 PDF 地址** and enter a public HTTPS URL, or choose local PDF with the file button.
5. Open Settings → choose DeepSeek / OpenAI → enter API Key → click **刷新官方列表** to fetch model options; select model and **测试模型**. The chosen ID is used directly in the API call. There is a **手动填写模型 ID** option for models absent from the list.
6. **保存设置** to apply. For API Key reuse after browser restart, check **在此设备保存 Key（关闭后仍可使用）**. This is *opt-in* and local storage is not an encrypted vault.
7. Click **分析**. Read Overview; ask questions or choose research prompt presets; copy/download Card as `.md`.

The compact top status displays the **current provider and exact model ID used for new requests** (for example, `DeepSeek · deepseek-flash`). Hover over the truncated label on narrow Side Panels to see the full ID. This is the *current configuration*, not a retrospective claim about which model generated earlier answers.

### Reasoning effort

In **模型设置**, choose OpenAI and a supported model. **推理强度** appears under the model picker for recognized IDs, including manually entered IDs. **模型默认** lets the provider choose. GPT-6.3 Astra and GPT-6 Luna offer low, medium, high and extra high. Higher effort can increase latency and cost.

**测试模型** uses the form selection. **保存设置** applies it to subsequent overviews, whole-paper questions, Reader discussions and translations. The header shows an explicit level alongside the model ID. Changing the model resets the level to the model default. Refreshing the catalog preserves the selection. For other providers and unrecognized IDs, the control stays hidden.

## Read the PDF already opened locally (`file://`)

Previously PaperPeek ignored `file://` URLs. Now it recognizes `file:///.../paper.pdf` opened in Chrome, subject to **file scheme permission**.

1. Open the PDF locally in Chrome.
2. At `chrome://extensions`, find **PaperPeek**, open its detail page, enable **Allow access to file URLs / 允许访问文件网址**.
3. Return to the local PDF tab and click **↻ 重新检测** → **分析**.

If you cannot enable that permission, the file-picker button still allows you to share **one chosen PDF** with the extension. The local file path is never included in model prompts or exported Markdown.

## Other websites

- **Direct `.pdf` URL:** recognized on HTTPS. The first analysis from a non-preauthorized website prompts for permission to that host.
- **Article page with `iframe/embed/object` or a PDF button:** detected using a DOM scan (works on ordinary accessible HTML). It does **not** search in restricted cross-origin frames.
- **Public URL without `.pdf` suffix:** explicit detection checks HEAD MIME; if inconclusive, a short ranged GET checks PDF signature.
- **Signed or authenticated publisher content:** may fail, because PaperPeek does not send login cookies by default. Save the permitted PDF yourself and use the file picker.
- **Blob URL, POST-only download, image-only PDF:** no automatic re-fetch/OCR. A later enhanced reader may cover more scenarios.

See [PDF support matrix](pdf-support.md).

## AI providers and model selection

Model list endpoints for **OpenAI** and **DeepSeek** are their official APIs. The list updates on entering Settings with an existing key and via **刷新官方列表**. Not all listed OpenAI models support the current **Chat Completions** API; always use **测试模型** before analyzing an entire PDF. Custom ID fallback is available; the current model configuration is not a cosmetic field.

DeepSeek fallback ID: `deepseek-flash` (the official catalog decides availability). OpenAI fallback ID: `gpt-4.1-mini`. Existing users' previously saved model choices remain until explicitly changed. Gemini uses a manually entered model ID this iteration; no Gemini API behavior change.

API keys are stored **separately per provider**. Switching providers does not copy the previous provider's key. Session keys disappear after browser session ends. Optional long-term local persistence survives reopening, until you press **清除 Key** or delete extension data.

## Reading and reusable Markdown

Overview highlights research problem, mechanism, evidence/limitations. Key technical terms should first appear as **中文术语（English Term）**. Assistant may make errors; verified findings link to text that matched a specific physical PDF page, while general chat page hints are not independently verified. Card is a concise stable Markdown digest, not a transcript or a substitute for the paper.

## Reader workflow

1. 在侧栏点击「在 PaperPeek 中阅读」。默认保留原网页并在新标签页打开。也可从旁边的菜单选择当前标签页。Chrome 原生 PDF 仍可配合侧栏阅读。
2. 点击概览中的证据或消息中的引用卡片。Reader 只在能唯一确认原文和坐标时短暂高亮。模型页码提示、跨页选文、重复且无法区分的段落只跳页。点击「返回阅读处」恢复跳转前的滚动位置、缩放和旋转。
3. 划选文字后点「问」，输入问题再发送。点「译」默认只翻译选文。需要消除术语歧义时点「结合邻文重译」，这会再发一次请求。经常需要邻文时，在「阅读设置」开启「划词翻译时结合邻文」并保存，之后点击「译（含邻文）」一次即可。额外文字来自选区起止页，前后各最多 1,200 字符。
4. 「引用」仅添加原文卡片。「将本轮问答加入主草稿」另会追加对应问题和 AI 回答，保留已有草稿。可编辑后再发送。主输入框最多 3,000 字符。若空间不足，请精简草稿后重试，或复制需要的片段。
5. 收起浮窗不会中止生成。已发送的问题、主动保存的翻译留在本机，可从左侧「讨论」找回或删除。临时翻译在关闭 Reader 后消失。关闭浏览器后，主草稿和会话清空。

若链接过期，请在「更多 → 重新选择 PDF」中选择相同文件。Reader 会核对 PDF 内容。另一版本的 PDF 需从侧栏重新载入，避免引文错位。

## Troubleshooting

| Problem | What to try |
|---|---|
| Local file can't load | Enable file URL access in extension details; alternatively choose file |
| Current page not recognized | Click ↻, choose candidate, paste PDF URL, or choose file |
| Site asks for login / download fails | Save allowed file via browser, then choose it manually |
| API model list fails | Check key/permissions, choose custom ID and Test Model |
| Model 404 | Refresh official list, choose a supported model, retest |
| Key vanishes after restart | Enable opt-in local key persistence and Save; confirm provider |
| Unsupported scanned PDF | OCR is not yet shipped |
| Formula/figure garbled | PDF.js text extraction may lose layout; visual crop is not shipped |

Never paste keys in issues, screenshots or debugging logs. Use a separate limited-quota API key.

## Markdown reading and Paper Card (v0.1.6)

**Ask:** AI responses now render Markdown headings, emphasis, nested lists, tables and fenced code as reading content. References such as `[PDF p.3]` are clickable *navigation hints* only; their source location is not independently verified. Raw HTML in the answer is escaped rather than executed, and remote images are never loaded automatically.

**Paper Card:** Open the **卡片** tab to read formatted Markdown by default. Press **查看源码** to inspect exact Markdown text; press **显示预览** to return to formatted reading. **复制 Markdown** and **保存 .md** use the original text, not a rendered HTML export. Your Obsidian workflow and file format are unchanged.

**Browser icon:** Chrome now shows the approved folded-paper/side-eye PNG logo at toolbar and extension settings sizes. If an old icon remains, reload the unpacked extension at `chrome://extensions` and check that the selected directory contains `icons/icon16.png`, `icon32.png`, `icon48.png`, and `icon128.png`.

## Mathematical formulas in AI explanations (v0.1.6)

AI responses and Paper Cards render common LaTeX locally. Supported forms include inline dollar math, inline parenthesis math, display double-dollar math, display bracket math, and common environments such as aligned, cases, and matrices. Fenced math/latex/tex blocks are treated as display equations.

PaperPeek also recognizes spaced formulas such as `$ x_i $`, displays followed by punctuation or PDF page hints, and table entries containing vertical bars. An equation inside a math fence may include its own delimiters. Use inline backticks or a `text` fence to show literal source.

The same rendering is used in:
- Side Panel Ask responses and the structured Overview;
- Reader local Ask and selection Translate windows;
- Paper Card preview.

Wide display equations scroll horizontally inside their own content area rather than widening the PDF or Side Panel. Malformed/unsupported commands remain visible as a fallback. KaTeX supports common LaTeX, not every package-specific macro or custom preamble.

**The PDF itself is not re-typeset.** The original PDF page remains authoritative. This feature typesets formulas written by the AI in its response. If PDF.js extraction omitted an equation, the renderer cannot reconstruct it.

The Card's **查看源码** mode, Copy Markdown and Save .md still contain the original Markdown/LaTeX source, not HTML. The exported file remains suitable for Obsidian and other Markdown tools.
