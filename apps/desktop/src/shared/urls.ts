/** Only http(s) links are ever rendered, so a pasted `javascript:` or `file:` URL can't run code or open local files. */
export function safeHttpUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  try {
    const u = new URL(t);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}
