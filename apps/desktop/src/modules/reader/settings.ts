/** Reader typography and presentation settings (doc 03 §09). */

export type ReaderMode = "normal" | "bionic" | "focus";
export type ReaderTheme = "dark" | "sepia" | "light";
export type ReaderFont = "serif" | "sans" | "mono";

export interface ReaderSettings {
  mode: ReaderMode;
  theme: ReaderTheme;
  font: ReaderFont;
  /** px */
  fontSize: number;
  lineHeight: number;
  /** em between paragraphs */
  paragraphSpacing: number;
  /** characters per line (max width in ch) */
  measure: number;
  /** Share of each word emphasised in Bionic mode. */
  bionicRatio: number;
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  mode: "normal",
  theme: "dark",
  font: "serif",
  fontSize: 18,
  lineHeight: 1.6,
  paragraphSpacing: 0.9,
  measure: 68,
  bionicRatio: 0.45,
};

export const SETTING_RANGES = {
  fontSize: { min: 12, max: 32, step: 1 },
  lineHeight: { min: 1.2, max: 2.4, step: 0.1 },
  paragraphSpacing: { min: 0, max: 2, step: 0.1 },
  measure: { min: 40, max: 100, step: 2 },
  bionicRatio: { min: 0.2, max: 0.7, step: 0.05 },
} as const;

const clamp = (v: number, r: { min: number; max: number }, fallback: number) => (Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : fallback);

/** Keeps every numeric setting in range and every choice valid (settings may come from storage). */
export function sanitizeSettings(s: Partial<ReaderSettings>): ReaderSettings {
  const d = DEFAULT_READER_SETTINGS;
  return {
    mode: s.mode === "bionic" || s.mode === "focus" || s.mode === "normal" ? s.mode : d.mode,
    theme: s.theme === "sepia" || s.theme === "light" || s.theme === "dark" ? s.theme : d.theme,
    font: s.font === "sans" || s.font === "mono" || s.font === "serif" ? s.font : d.font,
    fontSize: Math.round(clamp(Number(s.fontSize), SETTING_RANGES.fontSize, d.fontSize)),
    lineHeight: clamp(Number(s.lineHeight), SETTING_RANGES.lineHeight, d.lineHeight),
    paragraphSpacing: clamp(Number(s.paragraphSpacing), SETTING_RANGES.paragraphSpacing, d.paragraphSpacing),
    measure: Math.round(clamp(Number(s.measure), SETTING_RANGES.measure, d.measure)),
    bionicRatio: clamp(Number(s.bionicRatio), SETTING_RANGES.bionicRatio, d.bionicRatio),
  };
}

export const FONT_STACKS: Record<ReaderFont, string> = {
  serif: 'Georgia, "Cambria", "Times New Roman", serif',
  sans: '"Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
  mono: '"Cascadia Mono", Consolas, monospace',
};
