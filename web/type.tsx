import { Fragment, memo, ReactNode } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/stix-two-text/latin-400.css";
import "@fontsource/stix-two-text/latin-400-italic.css";

export const MathText = memo(function MathText({
  children,
  display = false,
}: {
  children: string;
  display?: boolean;
}) {
  return (
    <span
      className={display ? "equation" : "math"}
      dangerouslySetInnerHTML={{
        __html: katex.renderToString(children, {
          displayMode: display,
          trust: false,
        }),
      }}
    />
  );
});

// Plain text with inline mathematics between dollar signs. Punctuation that
// follows a formula stays on its line.
export function Prose({ children }: { children: string }) {
  const parts = children.split("$");
  return parts.map((s, i) => {
    if (!(i % 2))
      return <Fragment key={i}>{i ? s.replace(/^[.,;:)]+/, "") : s}</Fragment>;
    return (
      <span key={i} className="keep">
        <MathText>{s}</MathText>
        {parts[i + 1]?.match(/^[.,;:)]+/)?.[0]}
      </span>
    );
  });
}

// "-1.87e-4 m" becomes −1.87 × 10⁻⁴ m with a true superscript.
export function scientific(text: string): ReactNode {
  const s = text.replace(/^-/, "−");
  const m = s.match(/^(.*?\d)e([+-]?\d+)(.*)$/);
  if (!m) return s;
  return (
    <>
      {m[1]}
      <span className="times">×</span>10
      <sup>{String(Number(m[2])).replace("-", "−")}</sup>
      {m[3]}
    </>
  );
}

// A value and its unit at a precision and SI prefix fixed by a reference
// magnitude. Digits then keep their column while the value oscillates.
export function readout(
  v: number,
  ref: number,
  u: string,
  digits = 4,
): [string, string] {
  ref = Math.abs(ref);
  if (!isFinite(ref) || ref === 0) ref = Math.abs(v);
  if (isFinite(v) && Math.abs(v) >= 1000 * ref) ref = Math.abs(v);
  const i =
    isFinite(ref) && ref
      ? Math.max(-4, Math.min(3, Math.floor(Math.log10(ref) / 3)))
      : 0;
  const name = ["p", "n", "µ", "m", "", "k", "M", "G"][i + 4] + u;
  if (!isFinite(v)) return ["—", name];
  if (!ref) return ["0", name];
  const scaled = ref / 1000 ** i;
  if (scaled < 1e-3 || scaled >= 1e5) return [v.toExponential(digits - 1), u];
  const places = Math.max(0, digits - 1 - Math.floor(Math.log10(scaled)));
  return [fixed(v / 1000 ** i, places), name];
}
// toFixed without a negative zero.
export const fixed = (v: number, places: number) =>
  isFinite(v) ? v.toFixed(places).replace(/^-(0\.?0*)$/, "$1") : "—";
