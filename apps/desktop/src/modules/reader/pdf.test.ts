import { describe, expect, it } from "vitest";
import { formatFromName, parseDocument } from "./document";
import { PdfError, pagesToBlocks, parsePdf, validatePdfHeader } from "./pdf";

function makeMinimalPdf(pages: string[], { title, encrypted }: { title?: string; encrypted?: boolean } = {}): Uint8Array {
  const streams = pages
    .map((p) => {
      const body = `BT /F1 12 Tf 72 720 Td (${p}) Tj ET`;
      return `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
    })
    .join("\n");
  const info = title ? `/Title (${title})` : "";
  const enc = encrypted ? "/Encrypt 5 0 R" : "";
  const raw = `%PDF-1.4\n1 0 obj << ${info} ${enc} >> endobj\n${streams}\n%%EOF\n`;
  return new TextEncoder().encode(raw);
}

describe("Reader PDF support", () => {
  it("recognizes .pdf extension and extracts page blocks + metadata", async () => {
    expect(formatFromName("paper.PDF")).toBe("pdf");
    const pdf = makeMinimalPdf(["First page intro text.", "Second page conclusion."], { title: "Local Notes PDF" });
    const parsed = await parsePdf(pdf, "paper.pdf");
    expect(parsed.title).toBe("Local Notes PDF");
    expect(parsed.pageCount).toBe(2);
    expect(parsed.blocks[0]).toEqual({ kind: "heading", level: 1, text: "Page 1" });
    expect(parsed.blocks[1]).toEqual({ kind: "paragraph", text: "First page intro text." });
    expect(parsed.blocks[2]).toEqual({ kind: "heading", level: 1, text: "Page 2" });

    const doc = parseDocument(JSON.stringify({ blocks: parsed.blocks }), "pdf");
    expect(doc.toc.map((t) => t.title)).toEqual(["Page 1", "Page 2"]);
    expect(doc.wordCount).toBeGreaterThanOrEqual(6);
  });

  it("refuses invalid headers, encrypted PDFs, and empty pages cleanly", async () => {
    expect(() => validatePdfHeader(new TextEncoder().encode("not a pdf"))).toThrow(PdfError);
    await expect(parsePdf(makeMinimalPdf(["secret"], { encrypted: true }), "locked.pdf")).rejects.toThrow(/encrypted/i);
    expect(pagesToBlocks(["   ", ""])).toEqual([]);
  });
});
