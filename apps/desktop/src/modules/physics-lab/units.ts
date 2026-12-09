/** Engineering-notation parsing and formatting for component values (e.g. "10m", "4.7µ", "2.2k", "1e-6"). */

const PREFIX: Record<string, number> = { f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, µ: 1e-6, μ: 1e-6, m: 1e-3, "": 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };

/** Parses "10m", "4.7 µF", "2k2"-free plain forms, "1e-6", "-5"; the unit letters after the prefix are ignored. Returns null if unreadable. */
export function parseEng(raw: string, unit = ""): number | null {
  let t = raw.trim().replace(/\s+/g, "");
  if (unit && t.toLowerCase().endsWith(unit.toLowerCase())) t = t.slice(0, -unit.length);
  if (unit === "Ω" && /ohms?$/i.test(t)) t = t.replace(/ohms?$/i, "");
  const m = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)([fpnuµμmkKMG]?)$/.exec(t);
  if (!m) return null;
  const v = Number(m[1]) * PREFIX[m[2]!]!;
  return Number.isFinite(v) ? v : null;
}

const STEPS: [number, string][] = [
  [1e9, "G"],
  [1e6, "M"],
  [1e3, "k"],
  [1, ""],
  [1e-3, "m"],
  [1e-6, "µ"],
  [1e-9, "n"],
  [1e-12, "p"],
  [1e-15, "f"],
];

/** Formats with an SI prefix and 3 significant figures: 0.0047 F → "4.70 mF". */
export function formatEng(v: number, unit: string, digits = 3): string {
  if (!Number.isFinite(v)) return "—";
  if (v === 0) return `0 ${unit}`;
  const a = Math.abs(v);
  const [scale, prefix] = STEPS.find(([s]) => a >= s * 0.9995) ?? STEPS.at(-1)!;
  return `${Number((v / scale).toPrecision(digits))} ${prefix}${unit}`;
}
