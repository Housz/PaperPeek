import type { Provider, ReasoningEffort } from "../types";

export const EFFORT_LABELS: Record<ReasoningEffort, string> = {
  low: "低", medium: "中", high: "高", xhigh: "超高"
};

// Chat Completions text requests only. /models does not list supported efforts.
// Keep unknown IDs (including specialized variants) on their provider default.
const standard = ["low", "medium", "high"] as const;
const extended = [...standard, "xhigh"] as const;
const standardModels = new Set([
  "o1", "o3", "o3-mini", "o4-mini", "gpt-5", "gpt-5-mini", "gpt-5-nano", "gpt-5.1"
]);
const extendedModels = new Set([
  "gpt-5.2", "gpt-5.4", "gpt-5.4-mini", "gpt-5.4-nano", "gpt-5.5", "gpt-5.6-luna",
  "gpt-6-luna", "gpt-6-sol", "gpt-6.1-sol", "gpt-6.1-terra", "gpt-6.2-sol",
  "gpt-6.2-astra", "gpt-6.3-astra"
]);

export function reasoningOptions(provider: Provider, model: string): readonly ReasoningEffort[] {
  if (provider !== "openai") return [];
  const id = model.trim().replace(/-\d{4}-\d{2}-\d{2}$/, "");
  if (extendedModels.has(id)) return extended;
  return standardModels.has(id) ? standard : [];
}

export function validEffort(provider: Provider, model: string, value: unknown): ReasoningEffort | undefined {
  return reasoningOptions(provider, model).find(effort => effort === value);
}
