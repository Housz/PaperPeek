import MarkdownIt from "markdown-it";
import { katex } from "@mdit/plugin-katex";
import { installMathRules, protectTableMath } from "./markdown-math";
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
  // installMathRules handles delimiters and preserves the plugin's KaTeX rendering.
  delimiters: "all",
  // Display math can also occur inside a paragraph. Keep KaTeX's own
  // display span without inserting a nested paragraph in that case.
  transformer: (html, display) => display
    ? html.replace(/^<p class='katex-block'>/, "").replace(/<\/p>\s*$/, "")
    : html,
  macros: {
    "\\norm": "\\left\\lVert #1 \\right\\rVert", "\\abs": "\\left| #1 \\right|",
    "\\mathbbm": "\\mathbb", "\\mathds": "\\mathbb",
    "\\diag": "\\operatorname{diag}", "\\sgn": "\\operatorname{sgn}"
  },
  throwOnError: false,
  trust: false,
  strict: "ignore",
  maxExpand: 500,
  maxSize: 20,
  output: "htmlAndMathml",
  logger: () => "ignore" as const
});
installMathRules(renderer);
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

export function markdownToSafeHtml(source: string): string {
  const bounded = source.slice(0, MAX_MARKDOWN_LENGTH);
  return renderer.render(protectTableMath(bounded));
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
