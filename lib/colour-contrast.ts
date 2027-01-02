/**
 * WCAG 2.x colour contrast for hex colours. Pure: no DOM, no globals.
 *
 * Moved out of `components/tree/contrast-text-colour.ts` (#415) so that
 * `data/` can use it: the tree skin contrast check reads it, and `data/`
 * must not import from `components/`.
 */

/**
 * WCAG 2.x contrast ratio between two sRGB colours, expressed as
 * a number ≥ 1. AA requires ≥ 4.5 for normal text, ≥ 3.0 for large.
 */
export function contrastRatio(a: string, b: string): number {
  const la = relLuminance(a);
  const lb = relLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * sRGB relative luminance per WCAG 2.x. Channel values are gamma-
 * decoded to linear light, then weighted by photopic sensitivity
 * (R 0.2126, G 0.7152, B 0.0722).
 */
function relLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Parse a 3- or 6-digit hex string to 0–1 RGB. Tolerates an optional
 * leading `#` and either case. Anything malformed yields `NaN`s,
 * which propagate through `relLuminance` to `NaN` — caller-error
 * cases that the test suite would catch immediately.
 */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const cleaned = hex.replace('#', '');
  const expanded =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const r = parseInt(expanded.slice(0, 2), 16) / 255;
  const g = parseInt(expanded.slice(2, 4), 16) / 255;
  const b = parseInt(expanded.slice(4, 6), 16) / 255;
  return { r, g, b };
}
