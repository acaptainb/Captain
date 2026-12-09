/** SHA-256 of a string as lowercase hex. Used as a stable ID / snapshot fingerprint for imported content. */
export async function contentHash(text: string): Promise<string> {
  return bytesHash(new TextEncoder().encode(text));
}

/** SHA-256 of raw bytes (e.g. an EPUB file) as lowercase hex. */
export async function bytesHash(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
