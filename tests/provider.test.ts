import { describe, expect, it, vi } from "vitest";
import { askPrompt, overviewPrompt } from "../src/lib/prompts";
import {
  generateText, providerRequest, responseText, listModels,
  parseModelList, modelsEndpoint, likelyChatModel
} from "../src/lib/provider";

const key = "dummy-test-only-key";
describe("provider adapters", () => {
  it.each(["low", "medium", "high", "xhigh"] as const)("sets %s only on supported OpenAI requests", effort => {
    for (const model of ["gpt-6.3-astra", "gpt-6-luna", "gpt-5.4-mini-2026-03-17"]) {
      const { init } = providerRequest({
        provider: "openai", model, reasoningEffort: effort, apiKey: key, prompt: "question"
      });
      expect(JSON.parse(init.body as string)).toEqual({
        model, reasoning_effort: effort, messages: [{ role: "user", content: "question" }]
      });
    }
  });
  it("omits the field for model defaults, incompatible models and other providers", () => {
    const base = { provider: "openai", model: "gpt-6.3-astra", apiKey: key, prompt: "question" } as const;
    for (const request of [
      base,
      { ...base, model: "gpt-4.1-mini", reasoningEffort: "high" },
      { ...base, model: "gpt-6.3-astra-custom", reasoningEffort: "high" },
      { ...base, model: "o3-mini", reasoningEffort: "xhigh" },
      { ...base, provider: "deepseek", reasoningEffort: "low" },
      { ...base, provider: "gemini", reasoningEffort: "medium" }
    ] as const) {
      const body = providerRequest(request).init.body as string;
      expect(body).not.toContain("reasoning");
    }
    const { init } = providerRequest({ ...base, model: "o3-mini", reasoningEffort: "high" });
    expect(JSON.parse(init.body as string).reasoning_effort).toBe("high");
  });

  it.each(["openai", "deepseek", "gemini"] as const)(
    "sends the whole paper in one %s request per overview or question", async provider => {
      const first = "正文".repeat(62_501) + " end of first page";
      const last = "Evidence on the final page.";
      const paper = {
        id: "1", title: "Book", sourceUrl: null, truncated: false, totalPages: 2,
        pages: [{ page: 1, text: first }, { page: 2, text: last }]
      };
      for (const prompt of [overviewPrompt(paper), askPrompt(paper, "最后一页?", [])]) {
        const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
          const body = JSON.parse(init?.body as string);
          const input = provider === "gemini" ? body.contents[0].parts[0].text : body.messages[0].content;
          expect(input).toContain("[PDF page 1]\n" + first + "\n\n[PDF page 2]\n" + last);
          return Response.json(provider === "gemini"
            ? { candidates: [{ content: { parts: [{ text: "ok" }] } }] }
            : { choices: [{ message: { content: "ok" } }] });
        });
        await expect(generateText({ provider, model: "test", apiKey: key, prompt }, fetcher)).resolves.toBe("ok");
        expect(fetcher).toHaveBeenCalledOnce();
      }
    });

  it.each([
    ["openai", 400, { code: "context_length_exceeded", message: key }],
    ["openai", 400, { message: "Your input exceeds the context window of this model." }],
    ["openai", 400, { message: "Context length exceeded." }],
    ["deepseek", 400, { type: "invalid_request_error", message: "This model's maximum context length is 65536 tokens. " + key }],
    ["deepseek", 422, { message: "The input (9000 tokens) is longer than the model's context length (8000 tokens)." }],
    ["gemini", 400, { status: "INVALID_ARGUMENT", message: "The input token count (123456) exceeds the maximum number of tokens allowed (120000)." }],
    ["gemini", 413, { details: [{ reason: "INPUT_TOKEN_LIMIT_EXCEEDED" }] }],
    ["deepseek", 200, { type: "context_length_exceeded" }]
  ] as const)("explains %s context overflow safely (HTTP %i) without retry", async (provider, status, error) => {
    const fetcher = vi.fn(async () => Response.json({ error }, { status }));
    const result = generateText({ provider, model: "test", apiKey: key, prompt: "x" }, fetcher);
    await expect(result).rejects.toThrow(/超出.*上下文.*切换.*模型/);
    await expect(result).rejects.not.toThrow(key);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it.each([
    [400, "max_tokens exceeds the maximum output tokens allowed.", /HTTP 400/],
    [400, "Request contains an invalid argument.", /HTTP 400/],
    [413, "Input exceeds the maximum request size.", /请求体.*413/],
    [413, "Request Entity Too Large", /请求体.*413/],
    [429, "Input token count exceeds the maximum tokens per minute.", /配额/]
  ] as const)("distinguishes other HTTP %i failures from context overflow", async (status, message, expected) => {
    const fetcher = async () => new Response(message + " " + key, { status });
    const result = generateText({ provider: "openai", model: "test", apiKey: key, prompt: "x" }, fetcher);
    await expect(result).rejects.toThrow(expected);
    await expect(result).rejects.not.toThrow(/上下文|dummy-test-only-key/);
  });

  it("keeps existing Gemini API request shape", () => {
    const { url, init } = providerRequest({
      provider: "gemini", model: "gemini-2.5-flash", apiKey: key, prompt: "hello", json: true
    });
    expect(url).toContain("generateContent");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(key);
  });
  it("uses chosen IDs in OpenAI and DeepSeek requests", () => {
    for (const provider of ["openai", "deepseek"] as const) {
      const { url, init } = providerRequest({
        provider, model: "chosen-model", apiKey: key, prompt: "text"
      });
      expect(url).toContain("chat/completions");
      expect((init.headers as Record<string, string>).Authorization).toBe("Bearer " + key);
      expect(JSON.parse(init.body as string).model).toBe("chosen-model");
    }
  });
  it("reads official models and hides non-chat OpenAI offerings", () => {
    expect(modelsEndpoint("openai")).toBe("https://api.openai.com/v1/models");
    expect(modelsEndpoint("deepseek")).toBe("https://api.deepseek.com/models");
    expect(likelyChatModel("gpt-4.1-mini")).toBe(true);
    const openai = parseModelList("openai", { data: [
      { id: "gpt-4.1-mini" }, { id: "text-embedding-3-small" },
      { id: "gpt-image-1" }, { id: "o4-mini" }
    ] });
    expect(openai.map(m => m.id)).toEqual(["gpt-4.1-mini", "o4-mini"]);
    const deepseek = parseModelList("deepseek", { data: [
      { id: "deepseek-flash", name: "Flash", context_window: 1000000 },
      { id: "deepseek-v4-pro", name: "Pro" }
    ] });
    expect(deepseek[0]).toMatchObject({ id: "deepseek-flash", label: "Flash", contextWindow: 1000000 });
  });
  it("fetches official catalog with provider key only", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: "deepseek-flash" }]
    }), { status: 200, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch;
    const models = await listModels("deepseek", key, fetcher);
    expect(models[0].id).toBe("deepseek-flash");
    expect(fetcher).toHaveBeenCalledOnce();
    const [endpoint, config] = (fetcher as any).mock.calls[0];
    expect(endpoint).toBe("https://api.deepseek.com/models");
    expect(config.headers.Authorization).toBe("Bearer " + key);
  });
  it("parses textual answers and suppresses secret-bearing HTTP response bodies", async () => {
    expect(responseText("openai", { choices: [{ message: { content: "  fine  " } }] })).toBe("fine");
    const fetcher = vi.fn(async () => new Response("SECRET " + key, { status: 404 })) as unknown as typeof fetch;
    await expect(generateText({
      provider: "openai", model: "old-model", apiKey: key, prompt: "x"
    }, fetcher)).rejects.toThrow(/模型不可用/);
    await expect(listModels("openai", key, fetcher)).rejects.toThrow(/模型列表/);
  });
});
