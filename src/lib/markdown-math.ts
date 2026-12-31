import type { MarkdownIt } from "markdown-it";

const environments = new Set([
  "equation", "equation*", "align", "align*", "alignat", "alignat*",
  "gather", "gather*", "multline", "multline*", "flalign", "flalign*",
  "aligned", "alignedat", "gathered", "split", "cases", "matrix", "pmatrix",
  "bmatrix", "Bmatrix", "vmatrix", "Vmatrix", "smallmatrix", "array"
]);

interface Formula {
  content: string;
  display: boolean;
  end: number;
}

// Match just one pair. In particular a closing marker followed by punctuation,
// a citation or another formula must never consume the next display.
function formulaAt(src: string, start: number, limit: number): Formula | undefined {
  const first = src[start];
  if (first !== "$" && first !== "\\") return;
  let open: string, close: string;
  let display = true;
  let environment = false;
  if (first === "$") {
    display = src[start + 1] === "$";
    if (!display && /\w/.test(src[start - 1] || "")) return;
    open = close = display ? "$$" : "$";
  } else {
    const slash = src[start + 1] === "\\" ? "\\\\" : "\\";
    const next = src[start + slash.length];
    if (next === "(" || next === "[") {
      display = next === "[";
      open = slash + next;
      close = slash + (display ? "]" : ")");
    } else if (next === "b") {
      const match = /^\\begin\{([a-zA-Z]+\*?)\}/.exec(src.slice(start, start + 32));
      if (!match || !environments.has(match[1])) return;
      open = match[0];
      close = "\\end{" + match[1] + "}";
      environment = true;
    } else return;
  }
  const from = start + open.length;
  let to = from;
  for (; to + close.length <= limit; to++) {
    if (src.startsWith(close, to)) break;
    if (src.startsWith(open, to) || src[to] === "\x60") return;
    if (src[to] === "\\") to++; // Skip escaped delimiters and TeX row breaks.
  }
  if (to + close.length > limit || to === from) return;
  const end = to + close.length;
  const content = environment ? src.slice(start, end) : src.slice(from, to).trim();
  if (!content) return;
  if (open === "$") {
    // Keep prices, escaped dollars and word-internal dollar signs literal.
    if (/\w/.test(src[end] || "") && !/^(?:st|nd|rd|th)\b/.test(src.slice(end, end + 3))) return;
    if (/^[，。；、：,.;:]+$/.test(content)) return;
    const padded = /\s/.test(src[from]) || /\s/.test(src[to - 1]);
    if (padded && !/[\\^_+=<>*/{}|()[\]!-]/.test(content) &&
        !/^(?:\p{L}|\d+(?:\.\d+)?)$/u.test(content)) return;
    if (/^\d[\d,.]*\s+[\p{L}]+(?:\s|$)/u.test(content) && /\s/.test(src[to - 1])) return;
  }
  return { content, display, end };
}

function normalizeTex(tex: string): string {
  // Some JSON answers retain one extra escape layer around every command.
  // Keep real matrix/alignment row breaks, including \\[4pt], intact.
  if (/\\\\[a-zA-Z]+/.test(tex) && !/(^|[^\\])\\[a-zA-Z]+/.test(tex))
    tex = tex.replace(/\\\\/g, "\\");
  else if (!tex.includes("\\begin{"))
    tex = tex.replace(/\\\\(?=[a-zA-Z]{2,})/g, "\\");
  return tex.replace(/\\label\{[^{}]*\}/g, "")
    .replace(/\\(begin|end)\{multline\*?\}/g, "\\$1{gathered}")
    .replace(/\\(begin|end)\{flalign\*?\}/g, "\\$1{aligned}");
}

// Tables are split into cells before inline parsing. Escape one extra layer
// only for pipes inside a delimited expression in an actual Markdown table.
export function protectTableMath(source: string): string {
  if (!source.includes("|")) return source;
  const lines = source.split("\n");
  let fence = "";
  let inTable = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const marker = /^\s*(\x60{3,}|~{3,})/.exec(line)?.[1];
    if (marker && !fence) { fence = marker; inTable = false; continue; }
    if (fence) {
      if (marker?.startsWith(fence) && line.trim() === marker) fence = "";
      continue;
    }
    if (!line.includes("|")) { inTable = false; continue; }
    if (!inTable && !/^\s*\|?\s*:?-+:?\s*\|[\s:|-]*$/.test(lines[i + 1] || "")) continue;
    inTable = true;
    let out = "", last = 0;
    for (let pos = 0; pos < line.length;) {
      if (line[pos] === "\x60") {
        const end = line.indexOf("\x60", pos + 1);
        if (end !== -1) { pos = end + 1; continue; }
      }
      const math = formulaAt(line, pos, line.length);
      if (!math) { pos += line[pos] === "\\" ? 2 : 1; continue; }
      out += line.slice(last, pos) + line.slice(pos, math.end).replace(/\|/g, "\\|");
      pos = last = math.end;
    }
    if (last) lines[i] = out + line.slice(last);
  }
  return lines.join("\n");
}

export function installMathRules(md: MarkdownIt): void {
  // Reuse the plugin's KaTeX rendering and safety limits. Markdown handles code,
  // links, list indentation and blockquote prefixes before these rules run.
  md.block.ruler.disable(["math_block_dollar", "math_block_bracket"]);
  md.block.ruler.after("blockquote", "paper_math", (state, start, end, silent) => {
    const pos = state.bMarks[start] + state.tShift[start];
    const math = formulaAt(state.src, pos, state.eMarks[end - 1]);
    if (!math?.display) return false;
    let line = start;
    while (state.eMarks[line] < math.end) {
      line++;
      if (!state.isEmpty(line) && state.sCount[line] < state.blkIndent) return false;
    }
    const tail = state.src.slice(math.end, state.eMarks[line]);
    if (line === start && tail.trim()) return false;
    if (silent) return true;
    const block = state.getLines(start, line + 1, state.sCount[start], false).trimStart();
    const token = state.push("math_block", "math", 0);
    token.content = normalizeTex(formulaAt(block, 0, block.length)?.content ?? math.content);
    token.block = true;
    token.map = [start, line + 1];
    if (tail.trim()) {
      const suffix = state.push("inline", "", 0);
      suffix.content = tail.trimStart();
      suffix.children = [];
    }
    state.line = line + 1;
    return true;
  }, { alt: ["paragraph", "reference", "blockquote", "list"] });

  md.inline.ruler.disable(["math_inline_dollar", "math_inline_bracket"]);
  md.inline.ruler.before("escape", "paper_math", (state, silent) => {
    if (silent) return false;
    const math = formulaAt(state.src, state.pos, state.posMax);
    if (!math) return false;
    const token = state.push(math.display ? "math_block" : "math_inline", "math", 0);
    token.content = normalizeTex(math.content);
    state.pos = math.end;
    return true;
  });

  md.core.ruler.after("block", "paper_math_fences", state => {
    for (const token of state.tokens) {
      const indented = token.type === "code_block";
      if (!indented && (token.type !== "fence" || !/^(?:tex|latex|math)$/i.test(token.info.trim()))) continue;
      const content = token.content.trim();
      const inner = formulaAt(content, 0, content.length);
      if (indented && (!inner?.display || inner.end !== content.length)) continue;
      token.type = "math_block";
      token.content = normalizeTex(inner && inner.end === content.length ? inner.content : content);
    }
  });
}
