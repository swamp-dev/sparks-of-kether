import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { END_TURN_GUARD_MS, PlayScreen } from '../PlayScreen';
import { makeFullGame } from '@/test/fixtures';
import { seededRng } from '@/engine/rng';
import type { GameState } from '@/engine/types';

/**
 * #357: End turn is on offer from the start of the turn. A player
 * with no playable card passes without Meditating first. The shed
 * rule of #355 still holds: a hand over the cap owes its discard
 * before the seat moves.
 */

function activePlayer(container: HTMLElement): string | null | undefined {
  return container.querySelector('[data-play-screen]')?.getAttribute('data-active-player');
}

function endTurnButtons(container: HTMLElement): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('[data-action="end-turn"]')];
}

/** A hand of cards that open no path out of Malkuth. */
function strandedAtMalkuth(hand: readonly number[]): GameState {
  const base = makeFullGame({ playerCount: 2, seed: 1 });
  return {
    ...base,
    players: base.players.map((p) =>
      p.id === base.activePlayerId ? { ...p, hand: [...hand] } : p,
    ),
  };
}

describe('PlayScreen — pass the turn (#357)', () => {
  it('offers End turn, enabled, before any Move or Meditate', () => {
    const { container } = render(
      <PlayScreen initialState={strandedAtMalkuth([0, 1, 2])} rng={seededRng(2)} />,
    );
    const buttons = endTurnButtons(container);
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) expect(button.disabled).toBe(false);
  });

  it('End turn with no action taken hands the turn to the next player', () => {
    const state = strandedAtMalkuth([0, 1, 2]);
    const { container } = render(<PlayScreen initialState={state} rng={seededRng(2)} />);
    const [button] = endTurnButtons(container);
    if (!button) throw new Error('no End turn button');
    act(() => {
      fireEvent.click(button);
    });
    expect(activePlayer(container)).not.toBe(state.activePlayerId);
  });

  it('keeps Meditate on offer beside End turn', () => {
    const { container } = render(
      <PlayScreen initialState={strandedAtMalkuth([0, 1, 2])} rng={seededRng(2)} />,
    );
    const meditate = container.querySelector<HTMLButtonElement>('[data-action="meditate"]');
    expect(meditate).not.toBeNull();
    expect(meditate?.disabled).toBe(false);
  });
});

describe('PlayScreen — End turn does not carry over to the next seat (#357)', () => {
  // End turn is enabled on a fresh turn, in the very spot the last
  // player just pressed. A double-click, a held Enter or a click that
  // lands as the auto-advance fires must not pass the next player too.
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function click(container: HTMLElement, init?: MouseEventInit): void {
    const [button] = endTurnButtons(container);
    if (!button) throw new Error('no End turn button');
    act(() => {
      fireEvent.click(button, init);
    });
  }

  it('two quick clicks advance exactly one seat', () => {
    const state = strandedAtMalkuth([0, 1, 2]);
    const next = state.players.find((p) => p.id !== state.activePlayerId);
    const { container } = render(<PlayScreen initialState={state} rng={seededRng(2)} />);
    click(container);
    click(container);
    expect(activePlayer(container)).toBe(next?.id);
  });

  it('marks End turn unavailable for the guard window after the seat changes, then opens it', () => {
    const state = strandedAtMalkuth([0, 1, 2]);
    const { container } = render(<PlayScreen initialState={state} rng={seededRng(2)} />);
    for (const button of endTurnButtons(container)) {
      expect(button.getAttribute('aria-disabled')).not.toBe('true');
    }
    click(container);
    for (const button of endTurnButtons(container)) {
      expect(button.getAttribute('aria-disabled')).toBe('true');
    }
    act(() => {
      vi.advanceTimersByTime(END_TURN_GUARD_MS);
    });
    for (const button of endTurnButtons(container)) {
      expect(button.getAttribute('aria-disabled')).not.toBe('true');
    }
    click(container);
    expect(activePlayer(container)).toBe(state.activePlayerId);
  });

  it('ignores the second click of a double-click even on an open button', () => {
    const state = strandedAtMalkuth([0, 1, 2]);
    const { container } = render(<PlayScreen initialState={state} rng={seededRng(2)} />);
    click(container, { detail: 2 });
    expect(activePlayer(container)).toBe(state.activePlayerId);
  });

  it('ignores key repeat, so a held Enter passes one turn', () => {
    const { container } = render(
      <PlayScreen initialState={strandedAtMalkuth([0, 1, 2])} rng={seededRng(2)} />,
    );
    const [button] = endTurnButtons(container);
    if (!button) throw new Error('no End turn button');
    const held = fireEvent.keyDown(button, { key: 'Enter', repeat: true });
    // `fireEvent` returns false when the handler called preventDefault.
    expect(held).toBe(false);
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
  });
});
