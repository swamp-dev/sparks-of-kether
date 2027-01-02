import { describe, expect, it } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { PlayScreen } from '../PlayScreen';
import { seededRng } from '@/engine/rng';
import { makePlayer, makeState } from '@/test/fixtures';
import type { GameState } from '@/engine/types';

/**
 * #349 — the first player into Kether used to vanish from rotation with
 * no feedback: the hold view keyed on the active seat, and rotation
 * skips held seats, so nothing on the play surface said who waits.
 */

/** Every card except the two in hand: keeps each path open, so no `stranded` loss. */
const DECK = Array.from({ length: 22 }, (_, n) => n).filter((n) => n !== 2 && n !== 21);

/** Alex stands at Tiferet holding The High Priestess (path 13, Tiferet–Kether). */
function buildBeforeArrival(): GameState {
  return makeState(
    {},
    {
      players: [
        makePlayer({ id: 'p1', name: 'Alex', position: 'tiferet', hand: [2] }),
        makePlayer({ id: 'p2', name: 'Bea', position: 'malkuth', hand: [21], zodiacSign: 'leo' }),
      ],
      activePlayerId: 'p1',
      deck: DECK,
    },
  );
}

/** Alex already waits at the Crown; Bea climbs. */
function buildHeld(overrides: Partial<GameState> = {}): GameState {
  return makeState(
    {},
    {
      players: [
        makePlayer({ id: 'p1', name: 'Alex', position: 'kether', hand: [] }),
        makePlayer({ id: 'p2', name: 'Bea', position: 'malkuth', hand: [21], zodiacSign: 'leo' }),
      ],
      activePlayerId: 'p2',
      deck: DECK,
      discardPile: [2],
      ...overrides,
    },
  );
}

function stepIntoKether(container: HTMLElement): void {
  const card = container.querySelector('[data-card-slot][data-arcanum="2"]') as HTMLElement;
  act(() => {
    fireEvent.click(card);
  });
  const path = container.querySelector('[data-path="13"]') as SVGElement;
  act(() => {
    fireEvent.click(path);
  });
}

describe('PlayScreen — Kether arrival feedback in hot-seat (#349)', () => {
  it('shows an arrival overlay naming the player and the next climber', () => {
    const { container } = render(
      <PlayScreen initialState={buildBeforeArrival()} rng={seededRng(1)} />,
    );
    expect(container.querySelector('[data-kether-arrival]')).toBeNull();

    stepIntoKether(container);

    const overlay = container.querySelector('[data-kether-arrival]');
    expect(overlay).not.toBeNull();
    expect(overlay?.textContent).toContain('Alex stands at the Crown');
    expect(overlay?.textContent).toContain('Waiting for the rest of the team to arrive.');
    const pass = overlay?.querySelector('[data-action="kether-arrival-continue"]');
    expect(pass?.textContent).toBe('Pass to Bea');
  });

  it('holds the next turn banner back until the overlay is dismissed', () => {
    const { container } = render(
      <PlayScreen initialState={buildBeforeArrival()} rng={seededRng(1)} />,
    );
    stepIntoKether(container);
    expect(container.querySelector('[data-testid="turn-banner"]')).toBeNull();

    act(() => {
      fireEvent.click(
        container.querySelector('[data-action="kether-arrival-continue"]') as HTMLButtonElement,
      );
    });

    expect(container.querySelector('[data-kether-arrival]')).toBeNull();
    expect(container.querySelector('[data-testid="turn-banner"]')?.textContent).toContain('Bea');
  });

  it('shows no overlay on mount when a player already waits', () => {
    const { container } = render(<PlayScreen initialState={buildHeld()} rng={seededRng(1)} />);
    expect(container.querySelector('[data-kether-arrival]')).toBeNull();
  });
});

describe('PlayScreen — who waits at the Crown (#349)', () => {
  it('tells the climbing player who is waiting', () => {
    const { container } = render(<PlayScreen initialState={buildHeld()} rng={seededRng(1)} />);
    expect(container.querySelector('[data-turn-indicator]')?.textContent).toBe("Bea's turn");
    expect(container.querySelector('[data-crown-waiting]')?.textContent).toBe(
      'Alex waits at the Crown',
    );
  });

  it('shows no waiting line while nobody has arrived', () => {
    const { container } = render(
      <PlayScreen initialState={buildBeforeArrival()} rng={seededRng(1)} />,
    );
    expect(container.querySelector('[data-crown-waiting]')).toBeNull();
  });
});

describe('PlayScreen — hold view by local seat in multiplayer (#349)', () => {
  it('shows the hold view to the held player while another seat is active', () => {
    const { container } = render(
      <PlayScreen initialState={buildHeld()} rng={seededRng(1)} currentPlayerId="p1" />,
    );
    const hold = container.querySelector('[data-final-threshold-screen][data-sub-phase="hold"]');
    expect(hold).not.toBeNull();
    expect(hold?.textContent).toContain('You stand at the Crown');
    expect(container.querySelector('main[data-play-screen]')).toBeNull();
  });

  it('keeps the climbing player on the play surface, with the waiting line', () => {
    const { container } = render(
      <PlayScreen initialState={buildHeld()} rng={seededRng(1)} currentPlayerId="p2" />,
    );
    expect(container.querySelector('[data-final-threshold-screen]')).toBeNull();
    expect(container.querySelector('main[data-play-screen]')).not.toBeNull();
    expect(container.querySelector('[data-crown-waiting]')?.textContent).toBe(
      'Alex waits at the Crown',
    );
  });

  it('shows a stranded loss to the held player instead of the hold view', () => {
    // Alex's frozen hand holds the only card in the game that Bea could use.
    const stranded = buildHeld({
      players: [
        makePlayer({ id: 'p1', name: 'Alex', position: 'kether', hand: [2] }),
        makePlayer({ id: 'p2', name: 'Bea', position: 'malkuth', hand: [], zodiacSign: 'leo' }),
      ],
      deck: [],
      discardPile: [],
    });
    const { container } = render(
      <PlayScreen initialState={stranded} rng={seededRng(1)} currentPlayerId="p1" />,
    );
    expect(container.querySelector('[data-final-threshold-screen]')).toBeNull();
    const lost = container.querySelector('[data-play-screen][data-status="lost"]');
    expect(lost?.textContent).toContain('Alex waits at the Crown with a frozen hand');
  });
});

describe('PlayScreen — gifts and Kether-held players (#349)', () => {
  it('disables Gift card when the only ally waits at the Crown', () => {
    const { container } = render(<PlayScreen initialState={buildHeld()} rng={seededRng(1)} />);
    const gift = container.querySelector<HTMLButtonElement>('[data-action="gift-card"]');
    expect(gift).not.toBeNull();
    expect(gift?.disabled).toBe(true);
  });

  it('offers only still-climbing allies as recipients', () => {
    const state = buildHeld({
      players: [
        makePlayer({ id: 'p1', name: 'Alex', position: 'kether', hand: [] }),
        makePlayer({ id: 'p2', name: 'Bea', position: 'malkuth', hand: [21], zodiacSign: 'leo' }),
        makePlayer({ id: 'p3', name: 'Cy', position: 'malkuth', hand: [20], zodiacSign: 'virgo' }),
      ],
    });
    const { container } = render(<PlayScreen initialState={state} rng={seededRng(1)} />);
    act(() => {
      fireEvent.click(container.querySelector('[data-action="gift-card"]') as HTMLButtonElement);
    });
    const modal = container.querySelector('[data-gift-modal]') as HTMLElement;
    const firstCard = Array.from(modal.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.getAttribute('aria-label') !== 'Close',
    ) as HTMLButtonElement;
    act(() => {
      fireEvent.click(firstCard);
    });
    const names = Array.from(
      (container.querySelector('[data-gift-modal]') as HTMLElement).querySelectorAll('button'),
    )
      .filter((b) => b.getAttribute('aria-label') !== 'Close')
      .map((b) => b.textContent);
    expect(names).toEqual(['Cy']);
  });
});
