import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderHook } from '@testing-library/react';
import { EncounterScreen } from '../EncounterScreen';
import type { ChallengeContext } from '@/lib/challenge-types';
import { useTurn } from '@/lib/use-turn';
import { seededRng, type Rng } from '@/engine/rng';
import { makeFullGame } from '@/test/fixtures';
import { EMPTY_PENDING_MODIFIERS, type GameState } from '@/engine/types';

/**
 * Regression tests for #396: at Chesed with a gift staged, the result
 * dialog and the engine must agree.
 *
 * The engine passes every Chesed roll while a gift is staged ("Chesed
 * can never fail; only unfold"), whatever the d20 shows. The dialog used
 * to render its own pre-roll against the base DC, so a won encounter read
 * as Fail, with a Retry the reducer refused (`react-retry-on-pass`) and an
 * "Accept setback" for an encounter the player had won.
 */

const STAT = 8;

const chesedContext: ChallengeContext = {
  sefirah: 'chesed',
  stat: STAT,
  statLabel: 'Lovingkindness',
  availableAllies: [],
  availableCardBurns: 3,
  availableSparkBurns: 0,
};

/** Chesed, challenge/prep, with one gift already staged for the other player. */
function makeChesedGiftState(): GameState {
  const base = makeFullGame({ playerCount: 2, seed: 1 });
  const active = base.players.find((p) => p.id === base.activePlayerId);
  const other = base.players.find((p) => p.id !== base.activePlayerId);
  if (!active || !other) throw new Error('test setup: two players expected');
  const players = base.players.map((p) =>
    p.id === active.id
      ? {
          ...p,
          position: 'chesed' as const,
          hand: [1, 2, 3] as readonly number[],
          stats: { ...p.stats, lovingkindness: STAT },
        }
      : { ...p, position: 'chesed' as const },
  );
  return {
    ...base,
    players,
    phase: 'challenge',
    challengeSubPhase: 'prep',
    pendingModifiers: {
      ...EMPTY_PENDING_MODIFIERS,
      giftCards: [{ arcanum: 1, recipientId: other.id }],
    },
    lastOutcome: undefined,
    encounter: { sefirah: 'chesed', seed: 1, retryCount: 0 },
  };
}

/**
 * Mount the encounter with a d20 the test decides. `rollFor` receives
 * the two DCs the prep panel's preview shows (before and after the
 * gifts) and returns the face to roll.
 */
function rollAtChesed(
  rollFor: (dcs: { readonly reducedDC: number; readonly baseDC: number }) => number,
  context: ChallengeContext = chesedContext,
): {
  readonly reducedDC: number;
  readonly baseDC: number;
  readonly state: () => GameState;
} {
  const seeded = seededRng(1);
  let face = 1;
  const rng: Rng = {
    int: (min, max) => seeded.int(min, max),
    d20: () => face,
  };
  const initialState = makeChesedGiftState();
  const { result, rerender: rerenderHook } = renderHook(() => useTurn({ initialState, rng }));
  const player = initialState.players.find((p) => p.id === initialState.activePlayerId);
  if (!player) throw new Error('test setup: active player missing');
  const Wrapper = (): JSX.Element => (
    <EncounterScreen
      context={context}
      rng={rng}
      mode="hot-seat"
      turn={result.current}
      onResolved={(): void => undefined}
      player={player}
    />
  );
  const view = render(<Wrapper />);

  const preview = document.querySelector('[data-dc-preview]')?.textContent ?? '';
  const match = /DC (\d+) → (\d+)/.exec(preview);
  if (!match) throw new Error(`test setup: no DC preview, got "${preview}"`);
  const baseDC = Number(match[1]);
  const reducedDC = Number(match[2]);
  face = rollFor({ reducedDC, baseDC });

  act(() => {
    fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
  });
  act(() => {
    vi.advanceTimersByTime(800);
  });
  rerenderHook();
  view.rerender(<Wrapper />);
  return { reducedDC, baseDC, state: () => result.current.state };
}

describe('EncounterScreen — Chesed with a gift staged (#396)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows Pass and Continue for a roll between the reduced and the base DC', () => {
    vi.useFakeTimers();
    // total = reduced DC: passes the reduced DC, fails the base DC.
    const { reducedDC, baseDC, state } = rollAtChesed(({ reducedDC }) => reducedDC - STAT);
    expect(reducedDC).toBeLessThan(baseDC);

    const result = document.querySelector('[data-encounter-react] [role="status"]');
    expect(result?.getAttribute('data-result')).toBe('pass');
    expect(result?.textContent).toMatch(/Pass/);
    expect(document.querySelector('[data-action="continue"]')).not.toBeNull();
    expect(state().lastOutcome?.pass).toBe(true);
  });

  it('offers neither Retry nor Accept setback for a roll below the reduced DC', () => {
    vi.useFakeTimers();
    // A natural 1: total = 1 + stat, below the reduced DC.
    const { reducedDC, state } = rollAtChesed(() => 1);
    expect(1 + STAT).toBeLessThan(reducedDC);

    expect(document.querySelector('[data-fail-choice="retry"]')).toBeNull();
    expect(document.querySelector('[data-fail-choice="accept"]')).toBeNull();
    expect(
      document.querySelector('[data-encounter-react] [role="status"]')?.getAttribute('data-result'),
    ).toBe('pass');
    expect(document.querySelector('[data-action="continue"]')).not.toBeNull();
    expect(state().lastOutcome?.pass).toBe(true);
  });

  it('explains a pass whose total is below the DC, and only that one', () => {
    // "1 + 8 + 0 = 9 vs 11 / Pass" reads as a mistake without a reason.
    vi.useFakeTimers();
    rollAtChesed(() => 1);
    expect(document.querySelector('[data-forced-pass]')?.textContent).toMatch(/never fail/i);

    cleanup();
    rollAtChesed(({ reducedDC }) => reducedDC - STAT);
    expect(document.querySelector('[data-forced-pass]')).toBeNull();
  });

  it('shows the same DC in the result line as in the DC preview', () => {
    vi.useFakeTimers();
    const { reducedDC } = rollAtChesed(({ reducedDC }) => reducedDC - STAT);

    const line =
      document.querySelector('[data-encounter-react] [role="status"]')?.textContent ?? '';
    expect(line).toMatch(new RegExp(`vs ${reducedDC}(?!\\d)`));
    // The header above the dialog names the same DC.
    expect(document.querySelector('header')?.textContent ?? '').toMatch(
      new RegExp(`DC ${reducedDC}(?!\\d)`),
    );
  });

  it('shows the same DC in both places when a Soul Door is open at Chesed', () => {
    // Three signs have a Soul Door at Chesed (DC −2). The gifts lower
    // the DC the Door has already lowered.
    vi.useFakeTimers();
    const open = rollAtChesed(({ reducedDC }) => reducedDC - STAT, {
      ...chesedContext,
      soulDoorDelta: -2,
    });
    const line = document.querySelector('[data-encounter-react] [role="status"]')?.textContent;
    expect(line ?? '').toMatch(new RegExp(`vs ${open.reducedDC}(?!\\d)`));

    cleanup();
    const closed = rollAtChesed(({ reducedDC }) => reducedDC - STAT);
    expect(open.baseDC).toBe(closed.baseDC - 2);
    expect(open.reducedDC).toBe(closed.reducedDC - 2);
  });

  it('keeps the overflow bonus for a roll that passes the base DC, and only for that', () => {
    // The +1 Illumination overflow is for a roll that would have passed
    // the DC without the gifts. A roll between the two DCs and a natural
    // 1 both fall short of it.
    vi.useFakeTimers();
    const low = rollAtChesed(() => 1).state().illumination;
    cleanup();
    const between = rollAtChesed(({ reducedDC }) => reducedDC - STAT).state().illumination;
    cleanup();
    const over = rollAtChesed(({ baseDC }) => baseDC - STAT).state().illumination;

    expect(between).toBe(low);
    expect(over).toBe(low + 1);
  });
});
