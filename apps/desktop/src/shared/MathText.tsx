import { useMemo } from "react";
import { renderMathText } from "./math-text";
// KaTeX styles ship with the modules that render math, not with the app shell.
import "katex/dist/katex.min.css";

/** Rendered prose + LaTeX. renderMathText escapes all prose and runs KaTeX with trust: false (D-025). */
export function MathText({ text, className }: { text: string; className?: string }) {
  const html = useMemo(() => renderMathText(text), [text]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
