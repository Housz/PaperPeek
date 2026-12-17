// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import {
  attachPdfPageHints, markdownToSafeHtml, renderMarkdownInto
} from "../src/lib/markdown-view";

describe("safe scientific Markdown presentation (issue #7)", () => {
  it("renders headings, emphasis, lists, tables and fenced code", () => {
    const container = document.createElement("div");
    renderMarkdownInto(container,
      "## 研究结论\n\n**重要结果**\n\n- 论文问题\n- 核心方法\n\n" +
      "| 方法 | 结果 |\n|---|---|\n| Baseline | 72% |\n\n" +
      "~~~python\nprint('hello')\n~~~");
    expect(container.querySelector("h2")?.textContent).toBe("研究结论");
    expect(container.querySelector("strong")?.textContent).toBe("重要结果");
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector("table th")?.textContent).toBe("方法");
    expect(container.querySelector("pre code")?.textContent).toContain("print");
    expect(container.textContent).not.toContain("## 研究结论");
    expect(container.textContent).not.toContain("**重要结果**");
  });

  it("blocks HTML injection, unsafe URLs and automatic remote images", () => {
    const container = document.createElement("div");
    renderMarkdownInto(container,
      '<script>alert("xss")</script>\n\n' +
      '<img src=x onerror="alert(1)">\n\n' +
      '[evil](javascript:alert(1)) [local](file:///etc/passwd) ' +
      '[data](data:text/html;base64,AAA)\n\n' +
      '![tracking pixel](https://tracker.example/pixel.png)\n\n' +
      '[safe](https://example.com/paper.pdf)');
    expect(container.querySelector("script, img, iframe, svg, object")).toBeNull();
    expect(container.querySelectorAll("a")).toHaveLength(1);
    const safe = container.querySelector<HTMLAnchorElement>("a");
    expect(safe?.getAttribute("href")).toBe("https://example.com/paper.pdf");
    expect(safe?.getAttribute("rel")).toContain("noopener");
    expect(safe?.getAttribute("target")).toBe("_blank");
    expect(container.textContent).toContain('<script>alert("xss")</script>');
  });

  it("limits untrusted Markdown input", () => {
    expect(markdownToSafeHtml("a".repeat(120_100)).length).toBeLessThan(120_100);
  });

  it("makes bounded PDF page hints clickable without losing Markdown formatting", () => {
    const target = document.createElement("div");
    renderMarkdownInto(target, "## 结果\n\n**显著改善** [PDF p.3]，参考 [PDF p.88]。");
    const nav = vi.fn();
    attachPdfPageHints(target, 5, nav);
    const button = target.querySelector<HTMLButtonElement>("button.page-link");
    expect(button?.textContent).toContain("PDF p.3");
    expect(button?.getAttribute("title")).toContain("未经原文");
    button?.click();
    expect(nav).toHaveBeenCalledWith(3);
    expect(target.textContent).toContain("[PDF p.88]");
    expect(target.querySelector("strong")?.textContent).toBe("显著改善");
  });

  it("does not change citations in code or external links", () => {
    const target = document.createElement("div");
    const tick = String.fromCharCode(96);
    renderMarkdownInto(target, tick + "[PDF p.2]" + tick + " [PDF p.3] [Read](https://example.com)");
    attachPdfPageHints(target, 4, vi.fn());
    expect(target.querySelector("code")?.textContent).toBe("[PDF p.2]");
    expect(target.querySelectorAll("button.page-link")).toHaveLength(1);
    expect(target.querySelector("a")?.textContent).toBe("Read");
  });

  it("renders inline and display formulas in dollar and LaTeX bracket syntax", () => {
    const target = document.createElement("div");
    const source = String.raw`The energy is $E=mc^2$ and \(a^2+b^2=c^2\).

$$
\frac{1}{n}\sum_{i=1}^{n}x_i
$$

\[
\int_0^1 f(x)\,dx
\]`;
    renderMarkdownInto(target, source);
    expect(target.querySelectorAll(".katex")).toHaveLength(4);
    expect(target.querySelectorAll(".katex-display")).toHaveLength(2);
    expect(target.querySelector('annotation[encoding="application/x-tex"]')?.textContent)
      .toContain("E=mc^2");
    expect(target.textContent).not.toContain("\\\\(");
    expect(target.textContent).not.toContain("$$");
  });

  it("renders aligned, cases and LaTeX/TeX math fences", () => {
    const target = document.createElement("div");
    const source = String.raw`$$
\begin{aligned}
f(x) &= x^2 + 1 \\
g(x) &= \frac{1}{x}
\end{aligned}
$$

~~~latex
\begin{cases}
-x, & x < 0 \\
x, & x \ge 0
\end{cases}
~~~

~~~math
\begin{bmatrix} a & b \\ c & d \end{bmatrix}
~~~`;
    renderMarkdownInto(target, source);
    expect(target.querySelectorAll(".katex-display")).toHaveLength(3);
    expect(target.querySelectorAll(".katex")).toHaveLength(3);
    expect(target.querySelector("pre")).toBeNull();
    expect(target.textContent).not.toContain("\\\\begin{cases}");
  });

  it("supports equations inside lists and tables without changing Markdown structure", () => {
    const target = document.createElement("div");
    renderMarkdownInto(target,
      "| Method | Equation |\\n|---|---|\\n| Proposed | $E=mc^2$ |\\n\\n" +
      "- Objective: $\\\\min_x f(x)$\\n- Constraint: \\\\(g(x)\\\\leq 0\\\\)");
    expect(target.querySelector("table")).not.toBeNull();
    expect(target.querySelectorAll("li")).toHaveLength(2);
    expect(target.querySelectorAll(".katex")).toHaveLength(3);
  });

  it("does not misread currency or formula-looking text inside code fences", () => {
    const target = document.createElement("div");
    const source = String.raw`The plan costs $5 and $10 per month.

~~~text
$E=mc^2$
\[
x^2
\]
~~~`;
    renderMarkdownInto(target, source);
    expect(target.querySelectorAll(".katex")).toHaveLength(0);
    expect(target.querySelector("pre code")?.textContent).toContain("$E=mc^2$");
    expect(target.textContent).toContain("$5 and $10");
  });

  it("renders invalid TeX as a visible fallback and keeps untrusted TeX commands inert", () => {
    const target = document.createElement("div");
    renderMarkdownInto(target,
      String.raw`Invalid: $\notARealCommand{x}$

Unsafe: $\href{javascript:alert(1)}{click}$`);
    expect(target.querySelector(".katex-error")).not.toBeNull();
    expect(target.querySelector("a")).toBeNull();
    expect(target.querySelector("script, iframe, img, svg")).toBeNull();
  });

  it("never turns PDF page-like text inside a rendered formula into a navigation button", () => {
    const target = document.createElement("div");
    renderMarkdownInto(target, String.raw`$$\text{[PDF p.2]}$$ and [PDF p.3]`);
    const navigate = vi.fn();
    attachPdfPageHints(target, 5, navigate);
    expect(target.querySelectorAll("button.page-link")).toHaveLength(1);
    target.querySelector<HTMLButtonElement>("button.page-link")?.click();
    expect(navigate).toHaveBeenCalledWith(3);
  });

});
