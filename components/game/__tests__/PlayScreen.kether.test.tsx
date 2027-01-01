import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { AUTO_ADVANCE_DELAY_MS, PlayScreen } from '../PlayScreen';
import { initKetherRitual } from '@/engine/kether';
import { seededRng } from '@/engine/rng';
import { makePlayer, makeState } from '@/test/fixtures';
import type { GameState } from '@/engine/types';

/**
 * #562 — hot-seat chorus seat follows trial pointer.
 *
 * Pre-fix, `PlayScreen` mounted `FinalThresholdScreen` with
 * `player={players[activePlayerIndex]}`, but the trial gauntlet
 * rotates `state.ketherRitual.trialTurnIndex` independently. When
 * the first trial player is anyone other than the active player, the
 * screen rendered for the wrong seat — the active trial player saw no
 * Roll button and the rendered seat saw "Waiting for …" with no way
 * to advance.
 */

function buildKetherTrialState(): GameState {
  const player1 = makePlayer({
    id: 'p1',
    name: 'Alex',
    position: 'kether',
    hand: [],
    zodiacSign: 'aries',
  });
  const player2 = makePlayer({
    id: 'p2',
    name: 'Bea',
    position: 'kether',
    hand: [],
    zodiacSign: 'leo',
  });
  const baseState = makeState(
    {},
    {
      players: [player1, player2],
      activePlayerId: 'p1',
    },
  );
  // p2 arrives last (descending timestamp → p2 first in trial order).
  const initResult = initKetherRitual(baseState, { p1: 100, p2: 200 });
  if (!initResult.ok) {
    throw new Error(`buildKetherTrialState: initKetherRitual rejected — ${initResult.reason.kind}`);
  }
  return initResult.value;
}

describe('PlayScreen — hot-seat chorus seat follows trial pointer (#562)', () => {
  it('renders the FinalThresholdScreen for the current trial player, not the activePlayer', () => {
    // p2 is first trial player (last-arrived); activePlayerId is p1.
    // Pre-fix this rendered for p1 with no Roll button — frozen.
    const initial = buildKetherTrialState();
    render(<PlayScreen initialState={initial} rng={seededRng(1)} />);

    const status = document.querySelector('[data-trial-status]');
    expect(status?.textContent).toMatch(/Your turn/i);

    // Only the current trial player sees a Roll button.
    expect(document.querySelector('[data-action="kether-trial-resolve"]')).not.toBeNull();
  });

  it('rotates the rendered seat after a resolve so the next trial player can act', () => {
    // p2 resolves → trial pointer moves to p1 → the screen must now
    // render for p1 so they can also resolve.
    const initial = buildKetherTrialState();
    render(<PlayScreen initialState={initial} rng={seededRng(1)} />);

    const resolveBtn = document.querySelector(
      '[data-action="kether-trial-resolve"]',
    ) as HTMLButtonElement | null;
    expect(resolveBtn).not.toBeNull();
    if (!resolveBtn) return;
    act(() => {
      fireEvent.click(resolveBtn);
    });

    // After p2 resolves, the trial pointer is at p1. The rendered
    // seat must follow — p1 should now see a Roll button.
    const status = document.querySelector('[data-trial-status]');
    expect(status?.textContent).toMatch(/Your turn/i);
    expect(document.querySelector('[data-action="kether-trial-resolve"]')).not.toBeNull();
  });
});

/**
 * #394 — a finished game reaches its end screen.
 *
 * `ketherConfirmClosure` leaves `phase: 'end'` with `closureLocked: true`
 * and every player still at Kether. `isKetherHeld` is true for any player
 * at Kether outside `phase: 'kether'`, so the pre-ritual hold view used to
 * win over the win and loss screens and no hot-seat game could end.
 */
function buildPostClosureState(overrides: Partial<GameState>): GameState {
  const ritualState = buildKetherTrialState();
  const ritual = ritualState.ketherRitual;
  if (ritual === undefined) {
    throw new Error('buildPostClosureState: no ketherRitual on the trial state');
  }
  return {
    ...ritualState,
    phase: 'end',
    ketherRitual: { ...ritual, closureLocked: true },
    ...overrides,
  };
}

describe('PlayScreen — end screens after Confirm closure (#394)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the Kether celebration after closure on a won game', () => {
    const won = buildPostClosureState({ illumination: 10, separation: 0 });
    render(<PlayScreen initialState={won} rng={seededRng(1)} />);

    expect(document.querySelector('[data-kether-celebration]')).not.toBeNull();
    expect(document.querySelector('[data-final-threshold-screen]')).toBeNull();
  });

  it('shows the loss screen after closure on a lost game', () => {
    // Illumination short of Separation + 5: an Illumination-gap loss.
    const lost = buildPostClosureState({ illumination: 4, separation: 0 });
    render(<PlayScreen initialState={lost} rng={seededRng(1)} />);

    expect(document.querySelector('[data-play-screen][data-status="lost"]')).not.toBeNull();
    expect(document.querySelector('[data-final-threshold-screen]')).toBeNull();
  });

  it('shows the loss screen when Separation overflowed during the ritual', () => {
    const lost = buildPostClosureState({ illumination: 30, separation: 15 });
    render(<PlayScreen initialState={lost} rng={seededRng(1)} />);

    const screen = document.querySelector('[data-play-screen][data-status="lost"]');
    expect(screen?.textContent).toMatch(/Separation overflowed/);
  });

  // `phase: 'end'` arms the hot-seat auto-advance timer, which ends the
  // turn and moves the phase on to 'move' with every player still at
  // Kether. The end screen must survive that, so the gate cannot be the
  // phase.
  it.each([
    ['won', { illumination: 10, separation: 0 }, '[data-kether-celebration]'],
    ['lost', { illumination: 4, separation: 0 }, '[data-play-screen][data-status="lost"]'],
  ] as const)('stays on the %s end screen after the turn auto-advances', (_, meters, selector) => {
    vi.useFakeTimers();
    render(<PlayScreen initialState={buildPostClosureState(meters)} rng={seededRng(1)} />);

    act(() => {
      vi.advanceTimersByTime(AUTO_ADVANCE_DELAY_MS * 3);
    });

    expect(document.querySelector(selector)).not.toBeNull();
    expect(document.querySelector('[data-final-threshold-screen]')).toBeNull();
  });

  it('keeps the hold view for a player at Kether while the game is ongoing', () => {
    const arrived = makePlayer({ id: 'p1', name: 'Alex', position: 'kether', hand: [] });
    const climbing = makePlayer({ id: 'p2', name: 'Bea', position: 'tiferet', hand: [] });
    // Every arcanum is in the deck, so the climber can still reach Kether
    // and the game is not stranded (#376).
    const deck = Array.from({ length: 22 }, (_, arcanum) => arcanum);
    const ongoing = makeState({}, { players: [arrived, climbing], activePlayerId: 'p1', deck });
    render(<PlayScreen initialState={ongoing} rng={seededRng(1)} />);

    expect(
      document.querySelector('[data-final-threshold-screen][data-sub-phase="hold"]'),
    ).not.toBeNull();
  });
});
