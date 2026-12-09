/**
 * Minimal read-only ZIP reader for untrusted archives (EPUB, later DOCX/XLSX).
 * No dependency: entries are located through the central directory and
 * inflated with the platform's DecompressionStream("deflate-raw").
 *
 * Untrusted-input rules (doc 06 §7):
 *  - Only "stored" (0) and "deflate" (8) entries; encrypted entries are refused.
 *  - ZIP64 archives are refused (not needed for books).
 *  - Per-entry and total uncompressed limits, plus a compression-ratio limit,
 *    are enforced while inflating, so a "zip bomb" stops early instead of
 *    filling memory.
 *  - Entry names are never used as file paths.
 */

export class ZipError extends Error {}

export interface ZipLimits {
  maxEntryBytes: number;
  maxTotalBytes: number;
  /** Uncompressed ÷ compressed above this is treated as a bomb. */
  maxRatio: number;
  maxEntries: number;
}

export const DEFAULT_ZIP_LIMITS: ZipLimits = {
  maxEntryBytes: 50 * 1024 * 1024,
  maxTotalBytes: 200 * 1024 * 1024,
  // Deflate cannot exceed ~1032:1; only bombs get near it. Real books (even very repetitive markup) stay far below.
  maxRatio: 1000,
  maxEntries: 10_000,
};

export interface ZipEntry {
  name: string;
  method: number;
  flags: number;
  compressedSize: number;
  size: number;
  localHeaderOffset: number;
}

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

export class ZipReader {
  readonly entries: ReadonlyMap<string, ZipEntry>;
  private extracted = 0;

  constructor(
    private readonly bytes: Uint8Array,
    private readonly limits: ZipLimits = DEFAULT_ZIP_LIMITS,
  ) {
    this.entries = readCentralDirectory(bytes, limits);
  }

  has(name: string): boolean {
    return this.entries.has(name);
  }

  async read(name: string): Promise<Uint8Array> {
    const e = this.entries.get(name);
    if (!e) throw new ZipError(`missing file "${name.slice(0, 120)}"`);
    if (e.flags & 0x1) throw new ZipError("the archive is encrypted");
    if (e.size > this.limits.maxEntryBytes) throw new ZipError(`"${name.slice(0, 120)}" is too large`);
    if (e.compressedSize > 0 && e.size / e.compressedSize > this.limits.maxRatio) throw new ZipError("suspicious compression ratio (possible zip bomb)");

    const v = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    const o = e.localHeaderOffset;
    if (o + 30 > this.bytes.length || v.getUint32(o, true) !== LOC_SIG) throw new ZipError("corrupt local header");
    const start = o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true);
    const end = start + e.compressedSize;
    if (end > this.bytes.length) throw new ZipError("entry runs past the end of the file");
    const data = this.bytes.subarray(start, end);

    let out: Uint8Array;
    if (e.method === 0) out = data.slice();
    else if (e.method === 8) out = await this.inflate(data, Math.min(this.limits.maxEntryBytes, e.size || this.limits.maxEntryBytes));
    else throw new ZipError(`unsupported compression method ${e.method}`);
    if (out.length !== e.size) throw new ZipError("entry size does not match the directory");
    this.extracted += out.length;
    if (this.extracted > this.limits.maxTotalBytes) throw new ZipError("archive expands beyond the size limit");
    return out;
  }

  async readText(name: string): Promise<string> {
    return new TextDecoder("utf-8").decode(await this.read(name));
  }

  /** Inflates with a hard cap: stops reading as soon as `cap` bytes are exceeded. */
  private async inflate(data: Uint8Array, cap: number): Promise<Uint8Array> {
    const stream = bytesStream(data).pipeThrough(new DecompressionStream("deflate-raw"));
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > cap) {
          await reader.cancel();
          throw new ZipError("entry expands beyond its declared size (possible zip bomb)");
        }
        chunks.push(value);
      }
    } catch (e) {
      if (e instanceof ZipError) throw e;
      throw new ZipError("compressed data is corrupt");
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  }
}

function readCentralDirectory(bytes: Uint8Array, limits: ZipLimits): Map<string, ZipEntry> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end-of-central-directory record sits in the last 22 + up to 65,535 (comment) bytes.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (v.getUint32(i, true) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError("not a ZIP archive");
  const count = v.getUint16(eocd + 10, true);
  const cdSize = v.getUint32(eocd + 12, true);
  const cdOffset = v.getUint32(eocd + 16, true);
  if (count === 0xffff || cdOffset === 0xffffffff) throw new ZipError("ZIP64 archives are not supported");
  if (count > limits.maxEntries) throw new ZipError("too many files in the archive");
  if (cdOffset + cdSize > bytes.length) throw new ZipError("corrupt central directory");

  const entries = new Map<string, ZipEntry>();
  const decoder = new TextDecoder("utf-8");
  let p = cdOffset;
  for (let k = 0; k < count; k++) {
    if (p + 46 > bytes.length || v.getUint32(p, true) !== CEN_SIG) throw new ZipError("corrupt central directory entry");
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const entry: ZipEntry = {
      name,
      flags: v.getUint16(p + 8, true),
      method: v.getUint16(p + 10, true),
      compressedSize: v.getUint32(p + 20, true),
      size: v.getUint32(p + 24, true),
      localHeaderOffset: v.getUint32(p + 42, true),
    };
    if (entry.size === 0xffffffff || entry.compressedSize === 0xffffffff) throw new ZipError("ZIP64 archives are not supported");
    entries.set(name, entry);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/**
 * Builds a ZIP in memory (stored or deflated entries). Used by tests and
 * fixtures; never needed for reading.
 */
export async function buildZip(files: { name: string; data: Uint8Array | string; deflate?: boolean }[]): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const raw = typeof f.data === "string" ? enc.encode(f.data) : f.data;
    const body = f.deflate ? await collect(bytesStream(raw).pipeThrough(new CompressionStream("deflate-raw"))) : raw;
    const name = enc.encode(f.name);
    const crc = crc32(raw);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, LOC_SIG, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, f.deflate ? 8 : 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, CEN_SIG, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, f.deflate ? 8 : 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    parts.push(local, body);
    central.push(cen);
    offset += local.length + body.length;
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, EOCD_SIG, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const all = [...parts, ...central, eocd];
  const out = new Uint8Array(all.reduce((n, a) => n + a.length, 0));
  let at = 0;
  for (const a of all) {
    out.set(a, at);
    at += a.length;
  }
  return out;
}

/** A one-chunk byte stream (works in browsers, WebView2 and Node test environments alike). */
function bytesStream(data: Uint8Array): ReadableStream<BufferSource> {
  return new ReadableStream<BufferSource>({
    start(c) {
      c.enqueue(data as BufferSource);
      c.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function crc32(data: Uint8Array): number {
  let c = ~0;
  for (let i = 0; i < data.length; i++) {
    c ^= data[i]!;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
