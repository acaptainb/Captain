// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildZip } from "../../shared/zip";
import { blocksToDocument, buildPages } from "./document";
import { EpubError, chapterBlocks, parseEpub, resolveHref } from "./epub";

const CONTAINER = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

const OPF = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id">test-book</dc:identifier>
    <dc:title>A  Synthetic   Book</dc:title>
    <dc:creator>Test Author</dc:creator>
    <dc:language>en</dc:language>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
  </manifest>
  <spine>
    <itemref idref="nav" linear="no"/>
    <itemref idref="c2"/>
    <itemref idref="c1"/>
  </spine>
</package>`;

const xhtml = (title: string, body: string) => `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${title}</title><style>p{color:red}</style></head><body>${body}</body></html>`;

async function epub(extra: { name: string; data: string }[] = []) {
  return buildZip([
    { name: "mimetype", data: "application/epub+zip" },
    { name: "META-INF/container.xml", data: CONTAINER },
    { name: "OEBPS/content.opf", data: OPF, deflate: true },
    { name: "OEBPS/nav.xhtml", data: xhtml("Nav", "<nav><ol><li>skip me</li></ol></nav>") },
    {
      name: "OEBPS/text/ch1.xhtml",
      data: xhtml("One", "<h1>Chapter One</h1><p>First   paragraph with <em>emphasis</em>.</p><script>window.pwned = true</script><p># not a heading, * not a bullet</p>"),
      deflate: true,
    },
    { name: "OEBPS/text/ch2.xhtml", data: xhtml("Prologue", "<div>Intro text<p>Inner para</p>tail text</div><ul><li><p>Item</p></li></ul><pre>  code\n  block</pre>") },
    ...extra,
  ]);
}

describe("EPUB parsing", () => {
  it("reads metadata and chapters in spine order, skipping non-linear items", async () => {
    const b = await parseEpub(await epub());
    expect(b).toMatchObject({ title: "A Synthetic Book", author: "Test Author", language: "en", skipped: [] });
    expect(b.blocks.map((x) => [x.kind, x.text])).toEqual([
      ["heading", "Prologue"], // ch2 has no heading of its own: one is added from <title>
      ["paragraph", "Intro text"],
      ["paragraph", "Inner para"],
      ["paragraph", "tail text"],
      ["paragraph", "Item"],
      ["pre", "  code\n  block"],
      ["heading", "Chapter One"],
      ["paragraph", "First paragraph with emphasis."],
      ["paragraph", "# not a heading, * not a bullet"],
    ]);
  });

  it("never runs book scripts and drops script/style text", async () => {
    const b = await parseEpub(await epub());
    expect((globalThis as { pwned?: boolean }).pwned).toBeUndefined();
    expect(JSON.stringify(b.blocks)).not.toMatch(/pwned|color:red/);
  });

  it("starts a new page at every chapter", async () => {
    const doc = blocksToDocument((await parseEpub(await epub())).blocks);
    expect(doc.toc.map((t) => t.title)).toEqual(["Prologue", "Chapter One"]);
    expect(buildPages(doc.blocks)).toEqual([0, 6]);
  });

  it("refuses DRM-protected books instead of trying to bypass protection", async () => {
    await expect(parseEpub(await epub([{ name: "META-INF/encryption.xml", data: "<encryption/>" }]))).rejects.toThrow(/DRM-protected/);
  });

  it("explains unreadable files", async () => {
    await expect(parseEpub(new TextEncoder().encode("plain text, not an epub"))).rejects.toThrow(EpubError);
    const noContainer = await buildZip([{ name: "mimetype", data: "application/epub+zip" }]);
    await expect(parseEpub(noContainer)).rejects.toThrow(/could not be read: missing file "META-INF\/container.xml"/);
  });

  it("resolves hrefs inside the archive without escaping it", () => {
    expect(resolveHref("OEBPS/content.opf", "text/ch1.xhtml#x")).toBe("OEBPS/text/ch1.xhtml");
    expect(resolveHref("OEBPS/text/ch1.xhtml", "../img/a%20b.png")).toBe("OEBPS/img/a b.png");
    expect(resolveHref("OEBPS/content.opf", "../../../../etc/passwd")).toBe("etc/passwd");
  });

  it("extracts text blocks from HTML-ish chapters", () => {
    const doc = new DOMParser().parseFromString("<body><h2>T</h2><blockquote><p>q1</p><p>q2</p></blockquote><table><tr><td>cell</td></tr></table>loose<br>line</body>", "text/html");
    expect(chapterBlocks(doc).map((b) => b.text)).toEqual(["T", "q1", "q2", "cell", "loose line"]);
  });
});
