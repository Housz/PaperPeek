import { afterEach, describe, expect, it, vi } from "vitest";
import { getDocument } from "pdfjs-dist";
import {
  MAX_PDF_BYTES, assertPdfSize, fetchPdf, parsePdf, readPdfFile
} from "../src/lib/document";

vi.mock("pdfjs-dist", () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn() }));

const url = "https://example.org/graphics.pdf";
const limit = 500 * 1024 * 1024;
const tooLarge = /500 MiB/;

afterEach(() => { vi.unstubAllGlobals(); });

describe("PDF file size (#18)", () => {
  it("includes the 500 MiB boundary", () => {
    expect(MAX_PDF_BYTES).toBe(limit);
    expect(() => assertPdfSize(limit)).not.toThrow();
    expect(() => assertPdfSize(limit + 1)).toThrow(tooLarge);
  });

  it("keeps the entire page crossing 125,000 characters and all later pages", async () => {
    const texts = ["a".repeat(124_999), "跨越旧上限的段落".repeat(1000), "", "Last page evidence."];
    const cleanup = vi.fn();
    const destroy = vi.fn();
    const pdf = {
      numPages: texts.length,
      getMetadata: async () => ({ info: {} }),
      getPage: async (n: number) => ({
        getTextContent: async () => ({ items: [{ str: texts[n - 1] }] }),
        cleanup
      })
    };
    vi.mocked(getDocument).mockReturnValueOnce({
      promise: Promise.resolve(pdf), destroy
    } as unknown as ReturnType<typeof getDocument>);
    const result = await parsePdf(new TextEncoder().encode("%PDF-1.7").buffer, null);
    expect(result.truncated).toBe(false);
    expect(result.pages).toEqual(texts.map((text, index) => ({ page: index + 1, text })));
    expect(cleanup).toHaveBeenCalledTimes(texts.length);
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("checks a local file before allocating its buffer", async () => {
    const file = new File([], "graphics.pdf");
    vi.spyOn(file, "size", "get").mockReturnValueOnce(limit + 1).mockReturnValue(limit);
    const arrayBuffer = vi.spyOn(file, "arrayBuffer");
    await expect(readPdfFile(file)).rejects.toThrow(tooLarge);
    expect(arrayBuffer).not.toHaveBeenCalled();
    await readPdfFile(file);
    expect(arrayBuffer).toHaveBeenCalledOnce();
  });

  it("rejects an oversized buffer before parsing or hashing it", async () => {
    await expect(parsePdf({ byteLength: limit + 1 } as ArrayBuffer, null)).rejects.toThrow(tooLarge);
  });

  it("cancels an oversized download at the headers", async () => {
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({ cancel }), {
      headers: { "Content-Length": String(limit + 1) }
    });
    vi.stubGlobal("fetch", vi.fn(async () => response));
    await expect(fetchPdf(url)).rejects.toThrow(tooLarge);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each([undefined, "1024"])("checks actual bytes even with Content-Length %s", async declared => {
    // Reuse a single chunk so the overflow test doesn't allocate a 500 MiB fixture.
    const chunk = new Uint8Array(1024 * 1024);
    const cancel = vi.fn();
    let count = 0;
    const stream = new ReadableStream({
      pull(controller) {
        if (count < 500) controller.enqueue(chunk);
        else if (count === 500) controller.enqueue(new Uint8Array(1));
        else controller.error(new Error("Expected download to stop at the limit"));
        count++;
      },
      cancel
    }, { highWaterMark: 0 });
    const response = new Response(stream, { headers: declared ? { "Content-Length": declared } : {} });
    vi.stubGlobal("fetch", vi.fn(async () => response));
    await expect(fetchPdf(url)).rejects.toThrow(tooLarge);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("preserves all bytes when the declared size is allowed", async () => {
    const response = new Response(new Uint8Array([1, 2, 3]), {
      headers: { "Content-Length": String(limit) }
    });
    vi.stubGlobal("fetch", vi.fn(async () => response));
    expect(new Uint8Array(await fetchPdf(url))).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("checks the non-streaming response fallback", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, headers: new Headers(), body: null, arrayBuffer: async () => ({ byteLength: limit + 1 })
    })));
    await expect(fetchPdf(url)).rejects.toThrow(tooLarge);
  });
});
