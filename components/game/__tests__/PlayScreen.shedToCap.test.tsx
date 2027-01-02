import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import type * as SupabaseLib from '@/lib/supabase';
import { PlayScreen } from '../PlayScreen';
import { makeFullGame } from '@/test/fixtures';
import { seededRng } from '@/engine/rng';
import { HAND_CAP } from '@/engine/setup';
import type { GameState } from '@/engine/types';

// Multiplayer dispatch reads the session token before it POSTs.
vi.mock('@/lib/supabase', async (importOriginal) => {
  const real = await importOriginal<typeof SupabaseLib>();
  return {
    ...real,
    getSupabaseBrowserClient: () => ({
      auth: {
        getSession: () => Promise.resolve({ data: { session: { access_token: 'test-token' } } }),
      },
    }),
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * #355 — the over-cap discard flow. End turn with more than HAND_CAP
 * cards asks the player to shed the excess; paying the last owed card
 * completes the End turn they already asked for.
 */

/** The active player has meditated to `handSize` cards and may end the turn. */
function makeOverCapState(handSize: number): GameState {
  const base = makeFullGame({ playerCount: 2, seed: 1 });
  const hand = Array.from({ length: handSize }, (_, i) => i);
  return {
    ...base,
    phase: 'move',
    meditatedThisTurn: true,
    players: base.players.map((p) => (p.id === base.activePlayerId ? { ...p, hand } : p)),
  };
}

function click(container: HTMLElement, selector: string): void {
  const el = container.querySelector<HTMLElement>(selector);
  if (el === null) throw new Error(`no ${selector} on the page`);
  act(() => {
    fireEvent.click(el);
  });
}

/** Clicks, then lets the fire-and-forget dispatch reach `fetch`. */
async function clickAndFlush(container: HTMLElement, selector: string): Promise<void> {
  const el = container.querySelector<HTMLElement>(selector);
  if (el === null) throw new Error(`no ${selector} on the page`);
  await act(async () => {
    fireEvent.click(el);
    await Promise.resolve();
    await Promise.resolve();
  });
}

function spyOnFetch() {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ ok: true, eventId: 1 }), { status: 200 })),
    );
}

/** The `kind` of every action POSTed to the events route, in order. */
function postedKinds(fetchSpy: ReturnType<typeof spyOnFetch>): unknown[] {
  return fetchSpy.mock.calls.map(([, init]) => {
    const body: unknown = JSON.parse(String(init?.body));
    return typeof body === 'object' && body !== null && 'kind' in body ? body.kind : undefined;
  });
}

function activePlayer(container: HTMLElement): string | null | undefined {
  return container.querySelector('[data-play-screen]')?.getAttribute('data-active-player');
}

describe('PlayScreen — shed-to-cap (#355)', () => {
  it('the banner shows the discard icon, not a ✕', () => {
    const { container } = render(
      <PlayScreen initialState={makeOverCapState(HAND_CAP + 1)} rng={seededRng(2)} />,
    );
    click(container, '[data-action="end-turn"]');

    const banner = container.querySelector('[data-discard-status]');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('Shed 1 Card');
    expect(banner?.textContent).not.toContain('✕');
    // Same glyph as the overlay on each card in the hand.
    expect(banner?.querySelector('[data-discard-glyph]')).not.toBeNull();
    expect(container.querySelector('[data-discard-icon] [data-discard-glyph]')).not.toBeNull();
    // Screen readers get words where sighted players get the glyph.
    expect(banner?.textContent).toContain('the discard icon');
  });

  it('shedding the last owed card ends the turn without a second click', () => {
    const state = makeOverCapState(HAND_CAP + 2);
    const { container } = render(<PlayScreen initialState={state} rng={seededRng(2)} />);
    click(container, '[data-action="end-turn"]');
    expect(container.querySelector('[data-discard-status]')?.textContent).toContain('Shed 2 Cards');

    click(container, '[data-discard-icon]');
    // One card still owed: the turn stays with the same player.
    expect(container.querySelector('[data-discard-status]')?.textContent).toContain('Shed 1 Card');
    expect(activePlayer(container)).toBe(state.activePlayerId);

    click(container, '[data-discard-icon]');
    expect(container.querySelector('[data-discard-status]')).toBeNull();
    expect(activePlayer(container)).not.toBe(state.activePlayerId);
  });

  it('End turn is disabled while a discard is owed', () => {
    const { container } = render(
      <PlayScreen initialState={makeOverCapState(HAND_CAP + 1)} rng={seededRng(2)} />,
    );
    const endTurn = (): HTMLButtonElement[] => [
      ...container.querySelectorAll<HTMLButtonElement>('[data-action="end-turn"]'),
    ];
    expect(endTurn().length).toBeGreaterThan(0);
    expect(endTurn().every((button) => !button.disabled)).toBe(true);

    click(container, '[data-action="end-turn"]');
    expect(endTurn().length).toBeGreaterThan(0);
    expect(endTurn().every((button) => button.disabled)).toBe(true);
  });

  // What this checks is the client's side only: the second `end-turn`
  // leaves the client. The server does not honour it yet, because
  // `useTurn.discard` never sends the discard (#373), so online the
  // shed still cannot be completed.
  it('multiplayer: the client sends end-turn again after the last owed discard (the server ignores it until #373)', async () => {
    const fetchSpy = spyOnFetch();
    const state = makeOverCapState(HAND_CAP + 1);
    const { container } = render(
      <PlayScreen
        initialState={state}
        rng={seededRng(2)}
        roomCode="ABCD"
        currentPlayerId={state.activePlayerId}
        remoteState={state}
      />,
    );
    await clickAndFlush(container, '[data-action="end-turn"]');
    expect(postedKinds(fetchSpy)).toEqual(['end-turn']);

    await clickAndFlush(container, '[data-discard-icon]');
    expect(postedKinds(fetchSpy)).toEqual(['end-turn', 'end-turn']);
  });

  it('a waiting player does not end the turn when the active player finishes shedding', async () => {
    const fetchSpy = spyOnFetch();
    const base = makeOverCapState(HAND_CAP + 1);
    const waiting = base.players.find((p) => p.id !== base.activePlayerId);
    if (waiting === undefined) throw new Error('fixture has no second player');
    const owing: GameState = { ...base, pendingDiscard: { count: 1, requiredBy: 'end-of-turn' } };
    const paid: GameState = {
      ...base,
      pendingDiscard: undefined,
      players: base.players.map((p) =>
        p.id === base.activePlayerId ? { ...p, hand: p.hand.slice(1) } : p,
      ),
    };
    const props = {
      initialState: owing,
      rng: seededRng(2),
      roomCode: 'ABCD',
      currentPlayerId: waiting.id,
    };
    const { container, rerender } = render(<PlayScreen {...props} remoteState={owing} />);
    await act(async () => {
      rerender(<PlayScreen {...props} remoteState={paid} />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(activePlayer(container)).toBe(base.activePlayerId);
  });

  it('the next player does not end their own turn when a push clears the shed and passes the seat', async () => {
    const fetchSpy = spyOnFetch();
    const base = makeOverCapState(HAND_CAP + 1);
    const next = base.players.find((p) => p.id !== base.activePlayerId);
    if (next === undefined) throw new Error('fixture has no second player');
    const owing: GameState = { ...base, pendingDiscard: { count: 1, requiredBy: 'end-of-turn' } };
    const passed: GameState = {
      ...base,
      pendingDiscard: undefined,
      activePlayerId: next.id,
      players: base.players.map((p) =>
        p.id === base.activePlayerId ? { ...p, hand: p.hand.slice(1) } : p,
      ),
    };
    const props = {
      initialState: owing,
      rng: seededRng(2),
      roomCode: 'ABCD',
      currentPlayerId: next.id,
    };
    const { container, rerender } = render(<PlayScreen {...props} remoteState={owing} />);
    await act(async () => {
      rerender(<PlayScreen {...props} remoteState={passed} />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(activePlayer(container)).toBe(next.id);
  });
});
