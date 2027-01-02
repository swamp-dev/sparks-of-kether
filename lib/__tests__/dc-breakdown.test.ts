import { describe, expect, it } from 'vitest';
import { dcHeadline, dcSum, dcTotal } from '../dc-breakdown';

describe('dcSum', () => {
  it('shows the bare DC when nothing adjusts it', () => {
    expect(dcSum(14, [])).toBe('DC 14');
  });

  it('keeps the arrow form when one adjustment applies', () => {
    expect(dcSum(14, [{ label: 'Soul Door', delta: -2 }])).toBe('DC 14 → 12');
  });

  it('writes the whole sum when more than one adjustment applies (#352)', () => {
    expect(
      dcSum(14, [
        { label: 'shortcut', delta: 3 },
        { label: 'Soul Door', delta: -2 },
      ]),
    ).toBe('DC 14 + 3 (shortcut) − 2 (Soul Door) = 15');
  });

  it('leaves out an adjustment of zero', () => {
    expect(
      dcSum(13, [
        { label: 'shortcut', delta: 0 },
        { label: 'Soul Door', delta: -2 },
        { label: 'gifts', delta: 0 },
      ]),
    ).toBe('DC 13 → 11');
  });

  it('sums three adjustments in the order given', () => {
    expect(
      dcSum(13, [
        { label: 'Soul Door', delta: -2 },
        { label: 'gifts', delta: -3 },
        { label: 'Shell', delta: 2 },
      ]),
    ).toBe('DC 13 − 2 (Soul Door) − 3 (gifts) + 2 (Shell) = 10');
  });
});

describe('dcTotal', () => {
  it('adds every adjustment to the base DC', () => {
    expect(dcTotal(14, [])).toBe(14);
    expect(
      dcTotal(14, [
        { label: 'shortcut', delta: 3 },
        { label: 'Soul Door', delta: -2 },
      ]),
    ).toBe(15);
  });
});

describe('dcHeadline', () => {
  it('shows the bare DC when nothing adjusts it', () => {
    expect(dcHeadline(14, [])).toBe('DC 14');
  });

  it('names a single adjustment beside the adjusted DC', () => {
    expect(dcHeadline(14, [{ label: 'shortcut', delta: 3 }])).toBe('DC 17 (shortcut +3)');
    expect(dcHeadline(13, [{ label: 'gifts', delta: -3 }])).toBe('DC 10 (gifts −3)');
  });

  it('writes the whole sum when more than one adjustment applies', () => {
    expect(
      dcHeadline(14, [
        { label: 'shortcut', delta: 3 },
        { label: 'Soul Door', delta: -2 },
      ]),
    ).toBe('DC 14 + 3 (shortcut) − 2 (Soul Door) = 15');
  });
});
