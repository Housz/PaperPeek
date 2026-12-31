import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const file = (name: string) => readFileSync(resolve(process.cwd(), name), "utf8");
const workflow = file(".github/workflows/release.yml");
const manifest = JSON.parse(file("public/manifest.json")) as { version: string };
const pkg = JSON.parse(file("package.json")) as { version: string };

function extractRunBlocks(source: string): string[] {
  const lines = source.split(/\r?\n/);
  const scripts: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const opening = lines[i].match(/^(\s*)run:\s*\|\s*$/);
    if (!opening) continue;
    const indent = opening[1].length;
    const body: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j];
      if (line.trim()) {
        const leading = line.match(/^\s*/)?.[0].length ?? 0;
        if (leading <= indent) break;
        body.push(line.slice(indent + 2));
      } else {
        body.push("");
      }
    }
    scripts.push(body.join("\n"));
    i += body.length;
  }
  return scripts;
}

describe("GitHub Release publishing contract", () => {
  it("keeps the release version consistent in both manifests", () => {
    expect(pkg.version).toBe("0.1.7");
    expect(manifest.version).toBe(pkg.version);
    const lock = JSON.parse(file("package-lock.json"));
    expect(lock.version).toBe(pkg.version);
    expect(lock.packages[""].version).toBe(pkg.version);
  });

  it("publishes only from main or manual dispatch with scoped permissions", () => {
    expect(workflow).toContain("branches: [main]");
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain("contents: write");
    expect(workflow).toContain("statuses: write");
    expect(workflow).toContain("concurrency:");
    expect(workflow).not.toContain("pull_request:");
  });

  it("runs locked checks and packages the complete Reader + KaTeX extension", () => {
    expect(workflow).toContain("npm ci --legacy-peer-deps");
    expect(workflow).toContain("npm run check");
    expect(workflow).toContain("npm test");
    expect(workflow).toContain("npm run build");
    expect(workflow).toContain("test -s dist/manifest.json");
    expect(workflow).toContain("test -s dist/sidepanel.html");
    expect(workflow).toContain("test -s dist/reader.html");
    expect(workflow).toContain("test -s dist/assets/background.js");
    expect(workflow).toContain("grep -R -q 'katex'");
    expect(workflow).toContain("find dist -type f -name '*.woff2'");
    expect(workflow).toContain("grep -Eq '^assets/.*\\.woff2$'");
    expect(workflow).toContain("sha256sum");
    expect(workflow).toContain("unzip -t");
    expect(workflow).toContain("gh release create");
  });

  it("refuses to overwrite a version and verifies the downloaded Release ZIP", () => {
    expect(workflow).toContain('gh release view "$TAG"');
    expect(workflow).toContain("publish=false");
    expect(workflow).not.toContain("gh release upload");
    expect(workflow).toContain('ZIP_NAME="PaperPeek-${TAG}-chrome.zip"');
    expect(workflow).toContain("SHA256SUMS.txt");
    expect(workflow).toContain("gh release download");
    expect(workflow).toContain("sha256sum -c SHA256SUMS.txt");
    expect(workflow).toContain("if: steps.gate.outputs.publish == 'true' || steps.gate.outputs.publish == 'false'");
    expect(workflow).toContain("if: steps.verify.outcome == 'success' && steps.gate.outputs.publish == 'true'");
    expect(workflow).toContain("paperpeek/release-assets");
    expect(workflow).toContain("docs/releases/");
    expect(file("package.json")).toContain('"@mdit/plugin-katex": "1.2.1"');
    expect(file("package.json")).toContain('"katex": "0.19.1"');
    expect(file(`docs/releases/v${pkg.version}.md`)).toContain(`PaperPeek-v${pkg.version}-chrome.zip`);
  });

  it("contains each publish/verify/status step exactly once", () => {
    expect(workflow.match(/^\s+- name: Publish GitHub Release/gm) ?? []).toHaveLength(1);
    expect(workflow.match(/^\s+- name: Verify downloadable Release assets and checksum/gm) ?? []).toHaveLength(1);
    expect(workflow.match(/^\s+id: verify\s*$/gm) ?? []).toHaveLength(1);
    expect(workflow.match(/^\s+- name: Record verified release on GitHub commit/gm) ?? []).toHaveLength(1);
  });

  it.skipIf(process.platform === "win32")("validates every embedded shell script with bash -n", () => {
    const scripts = extractRunBlocks(workflow);
    expect(scripts.length).toBeGreaterThanOrEqual(6);
    for (const [index, script] of scripts.entries()) {
      const normalized = script.replace(/\$\{\{[\s\S]*?\}\}/g, "github_expression");
      const result = spawnSync("bash", ["-n"], { input: normalized, encoding: "utf8" });
      expect(result.error?.message ?? result.stderr, "shell syntax block " + index).toBe("");
      expect(result.status, "shell syntax block " + index).toBe(0);
    }
  });
});
