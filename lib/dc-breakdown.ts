/**
 * How a challenge's DC reads on screen (#352). Every DC-side adjustment
 * the screen applies goes through here, so the player can always work
 * the shown number out from the text.
 */

/** One DC-side adjustment: `delta` is added to the base DC. */
export interface DcAdjustment {
  readonly label: string;
  readonly delta: number;
}

// U+2212 minus sign, the typography of `design/soul-doors.md` § 6.
const MINUS = '−';

function applied(adjustments: readonly DcAdjustment[]): readonly DcAdjustment[] {
  return adjustments.filter((a) => a.delta !== 0);
}

/** The DC after every adjustment: the number the texts below end on. */
export function dcTotal(baseDC: number, adjustments: readonly DcAdjustment[]): number {
  return adjustments.reduce((sum, a) => sum + a.delta, baseDC);
}

/**
 * The DC with its arithmetic. No adjustment: `DC 14`. One: `DC 14 → 12`.
 * More: `DC 14 + 3 (shortcut) − 2 (Soul Door) = 15`. An arrow between
 * the base and the result of two adjustments hides one of them: a Door
 * that softens a shortcut reads as a Door that raised the DC.
 */
export function dcSum(baseDC: number, adjustments: readonly DcAdjustment[]): string {
  const terms = applied(adjustments);
  const result = dcTotal(baseDC, terms);
  if (terms.length === 0) return `DC ${baseDC}`;
  if (terms.length === 1) return `DC ${baseDC} → ${result}`;
  const sum = terms
    .map((a) => `${a.delta < 0 ? MINUS : '+'} ${Math.abs(a.delta)} (${a.label})`)
    .join(' ');
  return `DC ${baseDC} ${sum} = ${result}`;
}

/**
 * The DC for a header line. No adjustment: `DC 14`. One: the adjusted
 * DC and its cause, `DC 17 (shortcut +3)`. More: the whole sum.
 */
export function dcHeadline(baseDC: number, adjustments: readonly DcAdjustment[]): string {
  const terms = applied(adjustments);
  const [only] = terms;
  if (only === undefined || terms.length > 1) return dcSum(baseDC, terms);
  const sign = only.delta < 0 ? MINUS : '+';
  return `DC ${baseDC + only.delta} (${only.label} ${sign}${Math.abs(only.delta)})`;
}
