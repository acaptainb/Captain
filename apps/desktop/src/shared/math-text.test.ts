import { describe, expect, it } from "vitest";
import { escapeHtml, mathErrors, renderMathText, splitMath } from "./math-text";

// String.raw keeps every backslash exactly as written in LaTeX.
const r = String.raw;

describe("splitMath", () => {
  it("recognises all four delimiter styles", () => {
    const { tokens, unclosedAt } = splitMath(r`a $x$ b $$y$$ c \(z\) d \[w\]`);
    expect(unclosedAt).toBeNull();
    expect(tokens.filter((t) => t.kind !== "text").map((t) => [t.kind, t.value])).toEqual([
      ["inline", "x"],
      ["display", "y"],
      ["inline", "z"],
      ["display", "w"],
    ]);
  });

  it("leaves plain brackets and parentheses alone", () => {
    expect(splitMath("f(x) = [a, b] and (c)").tokens).toEqual([{ kind: "text", value: "f(x) = [a, b] and (c)" }]);
  });

  it("treats \\$ as a literal dollar, inside and outside math", () => {
    expect(splitMath(r`costs \$5 and \$6`).tokens).toEqual([{ kind: "text", value: "costs $5 and $6" }]);
    expect(splitMath(r`$a \$ b$`).tokens).toEqual([{ kind: "inline", value: r`a \$ b`, start: 0, end: 8 }]);
  });

  it("reports an unclosed delimiter and keeps the rest as text", () => {
    const res = splitMath("ok $x$ then $broken");
    expect(res.unclosedAt).toBe(12);
    expect(res.tokens.at(-1)).toEqual({ kind: "text", value: " then $broken" });
  });
});

describe("renderMathText", () => {
  it("escapes prose so markup cannot be injected", () => {
    const html = renderMathText('<script>alert(1)</script> & <img src=x onerror="y">');
    expect(html).not.toMatch(/<script|<img/);
    expect(html).toContain("&lt;script&gt;");
    expect(escapeHtml(`"'&<>`)).toBe("&quot;&#39;&amp;&lt;&gt;");
  });

  it("does not let math create links or HTML (trust: false)", () => {
    const html = renderMathText(r`$\href{javascript:alert(1)}{x}$ $\htmlClass{evil}{y}$ $\url{https://e.com}$`);
    expect(html).not.toMatch(/href=|class="evil"/);
  });

  it("renders math with KaTeX and splits paragraphs", () => {
    const html = renderMathText(r`Let $x^2$ be.
Next line.

New para $$\sum_{i=1}^n i$$`);
    expect(html.match(/class="mt-para"/g)).toHaveLength(2);
    expect(html).toContain('class="katex"');
    expect(html).toContain("<br>");
    expect(html).toContain('class="mt-display"');
  });

  it("shows bad TeX inline instead of throwing", () => {
    expect(() => renderMathText(r`$\frac{1}{$`)).not.toThrow();
    expect(mathErrors(r`fine $x$ bad $\frac{1}{$`)).toEqual([expect.objectContaining({ start: 13, tex: r`\frac{1}{` })]);
    expect(mathErrors(r`$x+y$ $$\int_0^1 f$$`)).toEqual([]);
  });

  it("returns nothing for blank input", () => {
    expect(renderMathText("  \n\n ")).toBe("");
  });
});
