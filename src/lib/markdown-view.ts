import MarkdownIt from "markdown-it";
import { katex } from "@mdit/plugin-katex";
import "katex/dist/katex.min.css";

/**
 * AI output, PDF excerpts and Markdown card titles are untrusted data.
 * markdown-it 15.0.3 is bundled locally (never loaded from a CDN).
 *
 * Security: raw HTML is escaped, executable / local links are rejected,
 * external images are disabled to avoid implicit tracking requests.
 */
const renderer = new MarkdownIt({
  html: false,
  linkify: false,
  breaks: true,
  typographer: false
}).use(katex, {
  // Support the common LLM/LaTeX forms: $...$, $$...$$, \(...\), \[...\].
  // Dollar parsing follows word-boundary rules, so ordinary currency prose is
  // not accidentally swallowed as a formula.
  delimiters: "all",
  mathFence: true,
  allowInlineWithSpace: false,
  throwOnError: false,
  trust: false,
  strict: "ignore",
  maxExpand: 500,
  maxSize: 20,
  output: "htmlAndMathml",
  logger: () => "ignore" as const
});
// Keep image parsing so its nested link cannot become a clickable tracking URL.
// Render only escaped alternative text; never create an image or network request.
renderer.renderer.rules.image = (tokens, index) =>
  renderer.utils.escapeHtml(tokens[index].content);
renderer.validateLink = (href: string) => /^https?:\/\//i.test(href);
renderer.renderer.rules.link_open = (tokens, index, options, env, self) => {
  const link = tokens[index];
  link.attrSet("target", "_blank");
  link.attrSet("rel", "noopener noreferrer");
  link.attrSet("referrerpolicy", "no-referrer");
  return self.renderToken(tokens, index, options);
};

export const MAX_MARKDOWN_LENGTH = 120_000;

/**
 * Treat explicit ```latex / ```tex fences as display math. Keep ordinary
 * code fences untouched and only inspect fence headers, never their content.
 * Users who need literal LaTeX source can use a ```text fence instead.
 */
function normalizeMathFences(source: string): string {
  const lines = source.split(/\r?\n/);
  let activeFence: { marker: "`" | "~"; length: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (activeFence) {
      const marker = activeFence.marker === String.fromCharCode(96) ? String.fromCharCode(96) : "~";
      const close = new RegExp("^\\s*" + marker + "{" + activeFence.length + ",}\\s*$");
      if (close.test(line)) activeFence = null;
      continue;
    }
    const opening = line.match(/^(\s*)([\x60~]{3,})([^\s\x60~]*)(.*)$/);
    if (!opening) continue;
    const [, indent, fence, language, rest] = opening;
    activeFence = { marker: fence[0] as "`" | "~", length: fence.length };
    if (/^(?:latex|tex)$/i.test(language)) {
      lines[i] = indent + fence + "math" + rest;
    }
  }
  return lines.join("\n");
}

const DISPLAY_ENVIRONMENTS = new Set([
  "equation", "equation*", "align", "align*", "alignat", "alignat*",
  "gather", "gather*", "multline", "multline*", "flalign", "flalign*",
  "aligned", "gathered", "split", "cases", "matrix", "pmatrix",
  "bmatrix", "Bmatrix", "vmatrix", "Vmatrix", "smallmatrix", "array"
]);

/**
 * Standalone LaTeX environments are valid display math in LaTeX but are not
 * themselves Markdown delimiters. Wrap recognized, balanced block environments
 * for KaTeX while leaving fenced code and already-delimited math untouched.
 */
function wrapStandaloneMathEnvironments(source: string): string {
  const lines = source.split(/\r?\n/);
  const output: string[] = [];
  let activeFence: { marker: string; length: number } | null = null;
  const displayDelimiter = String.fromCharCode(36).repeat(2);
  let displayEnd: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (activeFence) {
      output.push(line);
      const close = new RegExp("^\\s*" + activeFence.marker + "{" + activeFence.length + ",}\\s*$");
      if (close.test(line)) activeFence = null;
      continue;
    }
    const opening = line.match(/^(\s*)([\x60~]{3,})([^\s\x60~]*)(.*)$/);
    if (opening) {
      activeFence = { marker: opening[2][0], length: opening[2].length };
      output.push(line);
      continue;
    }
    const trimmed = line.trim();
    if (displayEnd) {
      output.push(line);
      if (trimmed === displayEnd) displayEnd = null;
      continue;
    }
    if (trimmed === displayDelimiter) {
      displayEnd = displayDelimiter;
      output.push(line);
      continue;
    }
    if (trimmed === "\\[") {
      displayEnd = "\\]";
      output.push(line);
      continue;
    }
    const begin = line.match(/^(\s*)\\begin\{([A-Za-z]+\*?)\}/);
    if (!begin || !DISPLAY_ENVIRONMENTS.has(begin[2])) {
      output.push(line);
      continue;
    }
    const indent = begin[1];
    const endToken = "\\end{" + begin[2] + "}";
    let endIndex = i;
    while (endIndex < lines.length && !lines[endIndex].includes(endToken)) endIndex++;
    if (endIndex >= lines.length) {
      output.push(line);
      continue;
    }
    output.push(indent + displayDelimiter);
    for (let j = i; j <= endIndex; j++) output.push(lines[j]);
    output.push(indent + displayDelimiter);
    i = endIndex;
  }
  return output.join("\n");
}

export function markdownToSafeHtml(source: string): string {
  const bounded = source.slice(0, MAX_MARKDOWN_LENGTH);
  return renderer.render(wrapStandaloneMathEnvironments(normalizeMathFences(bounded)));
}

/** Insert parser-produced markup, never model/PDF-authored HTML. */
export function renderMarkdownInto(element: HTMLElement, source: string): void {
  const html = markdownToSafeHtml(source);
  const documentFragment = new DOMParser().parseFromString(html, "text/html");
  const nodes = [...documentFragment.body.childNodes].map(node =>
    document.importNode(node, true)
  );
  element.replaceChildren(...nodes);
}

/**
 * Turn model-suggested [PDF p.N] text into page *hints*. They are not
 * evidence-verified, unlike the overview's exact-quote page matches.
 * Never alter inline code or external URLs.
 */
export function attachPdfPageHints(
  element: HTMLElement,
  maxPage: number,
  navigate: (page: number) => void
): void {
  if (!Number.isSafeInteger(maxPage) || maxPage < 1) return;
  // KaTeX emits both visible HTML and hidden MathML/TeX annotation text.
  // Mark every descendant text node so citation-like strings inside a formula
  // can never become a clickable PDF navigation hint.
  const mathTextNodes = new WeakSet<Text>();
  const mathRoots = element.querySelectorAll(".katex, .katex-display, math, annotation");
  for (const root of mathRoots) {
    const mathWalker = document.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
    let mathNode: Node | null;
    while ((mathNode = mathWalker.nextNode())) mathTextNodes.add(mathNode as Text);
  }
  const walker = document.createTreeWalker(element, 4 /* NodeFilter.SHOW_TEXT */);
  const matches: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node as Text;
    if (!/\[PDF p\.\d+\]/.test(text.data)) continue;
    const parent = text.parentElement;
    if (mathTextNodes.has(text) ||
        parent?.namespaceURI === "http://www.w3.org/1998/Math/MathML" ||
        parent?.closest("a, code, pre, button, .katex, .katex-display, math, annotation")) continue;
    matches.push(text);
  }
  for (const text of matches) {
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    const re = /\[PDF p\.(\d+)\]/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(text.data))) {
      fragment.append(document.createTextNode(text.data.slice(cursor, match.index)));
      const page = Number(match[1]);
      if (Number.isSafeInteger(page) && page >= 1 && page <= maxPage) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "page-link";
        button.textContent = "[PDF p." + page + "] ↗";
        button.title = "模型建议的页码；未经原文引用校验";
        button.setAttribute("aria-label", "跳转至 PDF 第 " + page + " 页（未验证）");
        button.addEventListener("click", () => navigate(page));
        fragment.append(button);
      } else {
        fragment.append(document.createTextNode(match[0]));
      }
      cursor = re.lastIndex;
    }
    fragment.append(document.createTextNode(text.data.slice(cursor)));
    text.replaceWith(fragment);
  }
}
