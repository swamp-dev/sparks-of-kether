import { describe, expect, it } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { PlayScreen } from '../PlayScreen';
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
