import { describe, expect, it } from "vitest";
import { buildZip, DEFAULT_ZIP_LIMITS, ZipError, ZipReader } from "./zip";

const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe("ZipReader", () => {
  it("reads stored and deflated entries", async () => {
    const big = "lorem ipsum ".repeat(2000);
    const zip = await buildZip([
      { name: "a.txt", data: "hello" },
      { name: "dir/b.txt", data: big, deflate: true },
    ]);
    const r = new ZipReader(zip);
    expect([...r.entries.keys()]).toEqual(["a.txt", "dir/b.txt"]);
    expect(text(await r.read("a.txt"))).toBe("hello");
    expect(await r.readText("dir/b.txt")).toBe(big);
    expect(r.entries.get("dir/b.txt")!.compressedSize).toBeLessThan(big.length / 10);
  });

  it("rejects non-zip data, missing entries, encryption and unknown methods", async () => {
    expect(() => new ZipReader(new TextEncoder().encode("not a zip at all, just text"))).toThrow(ZipError);
    const zip = await buildZip([{ name: "a.txt", data: "x" }]);
    const r = new ZipReader(zip);
    await expect(r.read("nope")).rejects.toThrow(/missing file/);

    const encrypted = zip.slice();
    // Set the "encrypted" flag in the central directory entry (offset 8 into it).
    const cen = encrypted.length - 22 - (46 + 5);
    encrypted[cen + 8] = 1;
    await expect(new ZipReader(encrypted).read("a.txt")).rejects.toThrow(/encrypted/);

    const method = zip.slice();
    method[method.length - 22 - (46 + 5) + 10] = 12; // bzip2
    await expect(new ZipReader(method).read("a.txt")).rejects.toThrow(/unsupported compression/);
  });

  it("stops a zip bomb that lies about its size", async () => {
    const zeros = new Uint8Array(5_000_000);
    const zip = await buildZip([{ name: "bomb", data: zeros, deflate: true }]);
    // Declared ratio is huge: refused before inflating.
    await expect(new ZipReader(zip).read("bomb")).rejects.toThrow(/compression ratio/);
    // Lie about the uncompressed size: inflation stops at the declared size.
    const liar = zip.slice();
    const cen = liar.length - 22 - (46 + 4);
    new DataView(liar.buffer).setUint32(cen + 24, 1000, true);
    await expect(new ZipReader(liar).read("bomb")).rejects.toThrow(/expands beyond its declared size/);
  });

  it("enforces the total size budget across entries", async () => {
    const chunk = "x".repeat(1000);
    const zip = await buildZip([
      { name: "1", data: chunk },
      { name: "2", data: chunk },
    ]);
    const r = new ZipReader(zip, { ...DEFAULT_ZIP_LIMITS, maxTotalBytes: 1500 });
    await r.read("1");
    await expect(r.read("2")).rejects.toThrow(/size limit/);
  });
});
