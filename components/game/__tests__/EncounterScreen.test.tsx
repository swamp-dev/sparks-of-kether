import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderHook } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EncounterScreen } from '../EncounterScreen';
import type { ChallengeContext } from '@/lib/challenge-types';
import { useTurn } from '@/lib/use-turn';
import { seededRng } from '@/engine/rng';
import { makeFullGame, makePlayer } from '@/test/fixtures';
import { EMPTY_PENDING_MODIFIERS, type GameState } from '@/engine/types';

/**
 * Tests for EncounterScreen (#228). The component renders three
 * visual sub-states (`prep` / `resolve` / `react`) driven by the
 * engine's `turn.challengeSubPhase`. These tests mount with a real
 * `useTurn` hook so the per-step methods (`prepAddModifier`,
 * `prepConfirm`, `reactRetry`) flow through the engine reducer.
 *
 * The convention — borrowed from the deprecated `ChallengeModal`
 * tests — uses `vi.useFakeTimers` to drive the resolve animation
 * deterministically.
 */

const baseContext: ChallengeContext = {
  sefirah: 'gevurah', // DC 15
  stat: 12,
  statLabel: 'Strength',
  availableAllies: [
    { id: 'ally1', name: 'Bea', stat: 10 },
    { id: 'ally2', name: 'Carla', stat: 8 },
  ],
  availableCardBurns: 3,
  availableSparkBurns: 2,
};

/**
 * Build a `GameState` parked at Gevurah in `'challenge'` phase, in
 * the `'prep'` sub-phase. The active player has a hand of 3 arcana
 * (so card-burn staging has something to consume) and 2 Sparks.
 */
function makeChallengeState(): GameState {
  const base = makeFullGame({ playerCount: 2, seed: 1 });
  const activeIdx = base.players.findIndex((p) => p.id === base.activePlayerId);
  const players = base.players.map((p, idx) =>
    idx === activeIdx
      ? {
          ...p,
          position: 'gevurah' as const,
          hand: [0, 1, 2] as readonly number[],
          sparksHeld: new Set(['chesed', 'tiferet']) as ReadonlySet<'chesed' | 'tiferet'>,
          // Override the stat so `baseContext.stat` (12) lines up.
          stats: { ...p.stats, strength: 12 },
        }
      : { ...p, position: 'gevurah' as const, stats: { ...p.stats, strength: 10 } },
  );
  return {
    ...base,
    players,
    phase: 'challenge',
    challengeSubPhase: 'prep',
    pendingModifiers: EMPTY_PENDING_MODIFIERS,
    lastOutcome: undefined,
  };
}

/**
 * Test wrapper — mounts `useTurn` and `EncounterScreen` together so
 * the component's per-step dispatches flow through a real reducer.
 */
function renderEncounter(opts: {
  readonly mode: 'hot-seat' | 'multiplayer';
  readonly initialState: GameState;
  readonly onResolved?: () => void;
  readonly onCancel?: () => void;
  readonly context?: ChallengeContext;
  readonly seed?: number;
}): {
  readonly turnHook: ReturnType<typeof useTurn>;
  readonly rerender: () => void;
} {
  const rng = seededRng(opts.seed ?? 1);
  const { result, rerender } = renderHook(() => useTurn({ initialState: opts.initialState, rng }));
  const player = opts.initialState.players.find((p) => p.id === opts.initialState.activePlayerId);
  // EncounterScreenProps is a discriminated union on `mode` —
  // multiplayer requires `player`, hot-seat treats it as optional.
  // Branch the JSX so TS narrows correctly without us asserting.
  const Wrapper = (): JSX.Element => {
    if (opts.mode === 'multiplayer') {
      if (!player) {
        throw new Error('renderEncounter (multiplayer): initialState must have an active player');
      }
      return (
        <EncounterScreen
          context={opts.context ?? baseContext}
          rng={rng}
          mode="multiplayer"
          turn={result.current}
          onResolved={opts.onResolved ?? ((): void => undefined)}
          {...(opts.onCancel ? { onCancel: opts.onCancel } : {})}
          player={player}
        />
      );
    }
    return (
      <EncounterScreen
        context={opts.context ?? baseContext}
        rng={rng}
        mode="hot-seat"
        turn={result.current}
        onResolved={opts.onResolved ?? ((): void => undefined)}
        {...(opts.onCancel ? { onCancel: opts.onCancel } : {})}
        {...(player ? { player } : {})}
      />
    );
  };
  const view = render(<Wrapper />);
  return {
    turnHook: result.current,
    rerender: () => {
      rerender();
      view.rerender(<Wrapper />);
    },
  };
}

describe('EncounterScreen — sub-state rendering', () => {
  it('renders prep sub-state when challengeSubPhase is "prep"', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const screenEl = document.querySelector('[data-encounter-screen]');
    expect(screenEl?.getAttribute('data-encounter-sub-phase')).toBe('prep');
    expect(document.querySelector('[data-encounter-prep]')).not.toBeNull();
  });

  it('exposes the Roll button in prep', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    expect(screen.getByRole('button', { name: /^Roll$/ })).toBeInTheDocument();
  });

  it('renders modifier-staging affordances in prep', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    expect(document.querySelector('[data-stepper="cardBurns"]')).not.toBeNull();
    expect(document.querySelector('[data-stepper="sparkBurns"]')).not.toBeNull();
    expect(document.querySelector('[data-modifier="assist"]')).not.toBeNull();
  });
});

describe('EncounterScreen — multiplayer staging', () => {
  it('clicking "Add card-burn" stepper dispatches prepAddModifier', () => {
    const state = makeChallengeState();
    const rng = seededRng(1);
    const { result } = renderHook(() => useTurn({ initialState: state, rng }));
    const player = state.players.find((p) => p.id === state.activePlayerId);
    if (!player) throw new Error('test setup: active player missing');
    const view = render(
      <EncounterScreen
        context={baseContext}
        rng={rng}
        mode="multiplayer"
        turn={result.current}
        onResolved={vi.fn()}
        player={player}
      />,
    );
    expect(result.current.pendingModifiers?.cardBurns).toEqual([]);
    const incBtn = document.querySelector(
      '[data-stepper="cardBurns"] button:last-of-type',
    ) as HTMLButtonElement;
    act(() => {
      fireEvent.click(incBtn);
    });
    // Reducer should have appended the head-of-hand arcanum (0).
    expect(result.current.pendingModifiers?.cardBurns.length).toBe(1);
    view.unmount();
  });

  it('toggling an ally checkbox dispatches assist-request in multiplayer mode', () => {
    const state = makeChallengeState();
    const rng = seededRng(1);
    const { result } = renderHook(() => useTurn({ initialState: state, rng }));
    const player = state.players.find((p) => p.id === state.activePlayerId);
    if (!player) throw new Error('test setup: active player missing');
    render(
      <EncounterScreen
        context={baseContext}
        rng={rng}
        mode="multiplayer"
        turn={result.current}
        onResolved={vi.fn()}
        player={player}
      />,
    );
    const ally1 = document.querySelector('[data-ally="ally1"] input') as HTMLInputElement;
    act(() => {
      fireEvent.click(ally1);
    });
    expect(result.current.pendingModifiers?.assistRequests).toContain('ally1');
  });

  it('shows the "ally is offering" indicator only in multiplayer mode', () => {
    const state = makeChallengeState();
    const rng = seededRng(1);
    const { result } = renderHook(() => useTurn({ initialState: state, rng }));
    const player = state.players.find((p) => p.id === state.activePlayerId);
    if (!player) throw new Error('test setup: active player missing');
    render(
      <EncounterScreen
        context={baseContext}
        rng={rng}
        mode="multiplayer"
        turn={result.current}
        onResolved={vi.fn()}
        player={player}
      />,
    );
    const ally1 = document.querySelector('[data-ally="ally1"] input') as HTMLInputElement;
    act(() => {
      fireEvent.click(ally1);
    });
    expect(document.querySelector('[data-ally-offering]')).not.toBeNull();
  });

  it('does not render "ally is offering" indicator in hot-seat mode', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const ally1 = document.querySelector('[data-ally="ally1"] input') as HTMLInputElement;
    act(() => {
      fireEvent.click(ally1);
    });
    expect(document.querySelector('[data-ally-offering]')).toBeNull();
  });
});

describe('EncounterScreen — resolve sub-state', () => {
  it('renders resolve animation with aria-live="polite" after Roll', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{ ...baseContext, stat: 18 }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      rerender();
      view.rerender(<Wrapper />);
      const screenEl = document.querySelector('[data-encounter-screen]');
      expect(screenEl?.getAttribute('data-encounter-sub-phase')).toBe('resolve');
      const status = document.querySelector('[data-encounter-resolve-status]');
      expect(status?.getAttribute('aria-live')).toBe('polite');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EncounterScreen — react sub-state (pass)', () => {
  it('renders Continue button after a passing roll', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          // Stat 18 against DC 15 — even d20=1 passes.
          context={{ ...baseContext, stat: 18, availableAllies: [] }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);
      expect(screen.getByRole('button', { name: /^Continue$/ })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('clicking Continue fires onResolved with pass=true', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const onResolved = vi.fn();
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{ ...baseContext, stat: 18, availableAllies: [] }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={onResolved}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Continue$/ }));
      });
      expect(onResolved).toHaveBeenCalledTimes(1);
      const arg = onResolved.mock.calls[0]?.[0];
      expect(arg?.pass).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EncounterScreen — react sub-state (fail)', () => {
  it('renders Retry and Accept setback buttons after a failed roll', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          // Stat 1 vs DC 15 — guaranteed fail.
          context={{ ...baseContext, stat: 1, availableAllies: [] }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);
      expect(document.querySelector('[data-fail-choice="retry"]')).not.toBeNull();
      expect(document.querySelector('[data-fail-choice="accept"]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('clicking Retry dispatches reactRetry and returns to prep sub-state', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const onResolved = vi.fn();
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const player = state.players.find((p) => p.id === state.activePlayerId);
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{ ...baseContext, stat: 1, availableAllies: [] }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={onResolved}
          {...(player ? { player } : {})}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);
      act(() => {
        fireEvent.click(document.querySelector('[data-fail-choice="retry"]') as HTMLButtonElement);
      });
      // After retry, engine sub-phase loops back to 'prep'.
      expect(result.current.challengeSubPhase).toBe('prep');
      // onResolved is NOT fired on retry — encounter stays open.
      expect(onResolved).not.toHaveBeenCalled();
      rerender();
      view.rerender(<Wrapper />);
      const screenEl = document.querySelector('[data-encounter-screen]');
      expect(screenEl?.getAttribute('data-encounter-sub-phase')).toBe('prep');
    } finally {
      vi.useRealTimers();
    }
  });

  it('clicking Accept setback fires onResolved with choice="accept"', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const onResolved = vi.fn();
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{ ...baseContext, stat: 1, availableAllies: [] }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={onResolved}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);
      act(() => {
        fireEvent.click(document.querySelector('[data-fail-choice="accept"]') as HTMLButtonElement);
      });
      expect(onResolved).toHaveBeenCalledTimes(1);
      const arg = onResolved.mock.calls[0]?.[0];
      expect(arg?.pass).toBe(false);
      expect(arg?.choice).toBe('accept');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EncounterScreen — accessibility', () => {
  it('uses role=dialog with aria-labelledby pointing at the title', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    const titleId = dialog?.getAttribute('aria-labelledby');
    expect(titleId).toBeTruthy();
    if (titleId) {
      expect(document.getElementById(titleId)).not.toBeNull();
    }
  });

  it('Roll button is reachable as a real <button>', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const roll = screen.getByRole('button', { name: /^Roll$/ });
    expect(roll.tagName.toLowerCase()).toBe('button');
    expect(roll.getAttribute('type')).toBe('button');
  });
});

describe('EncounterScreen — keyboard tab order (#283)', () => {
  /**
   * Pin the keyboard reachability of the panel-defining buttons:
   * prep's Roll, react-pass's Continue, react-fail's Retry / Accept
   * setback. Native `<button>` inherits this from the platform, but
   * a future refactor that swaps any of these for `<div onClick>`
   * would silently break keyboard users — and axe alone won't catch
   * a `<div role="button">` without a tabindex either, depending on
   * how it's structured. This test pins the contract.
   *
   * We assert two things per button:
   *   - it lives inside the encounter screen (so `Tab` from elsewhere
   *     in the dialog reaches it as the document walks the tree);
   *   - it is a real `<button>` element (so `Enter` / `Space` activate
   *     it without us wiring custom keyboard handlers).
   *
   * `tabIndex` on a real `<button>` defaults to 0 and is implicit; the
   * regression we're guarding against would surface as either a non-
   * button tag or an explicit `tabIndex={-1}` that pulls it out of
   * the tab cycle. We assert both directly.
   */
  function getInteractiveOrder(root: ParentNode): readonly HTMLElement[] {
    // Mirror the browser's tab order for native interactives: walk the
    // DOM in document order, keep elements that are interactive by
    // default and not explicitly removed via tabindex=-1 / disabled.
    const candidates = Array.from(
      root.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]'),
    );
    return candidates.filter((el) => {
      if (el.hasAttribute('disabled')) return false;
      const ti = el.getAttribute('tabindex');
      if (ti !== null && Number(ti) < 0) return false;
      return true;
    });
  }

  it('prep sub-state: Roll button is a real <button>, in document order, in the tab cycle', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const screenEl = document.querySelector('[data-encounter-screen]') as HTMLElement | null;
    expect(screenEl).not.toBeNull();
    if (screenEl === null) return;
    const order = getInteractiveOrder(screenEl);
    const roll = screen.getByRole('button', { name: /^Roll$/ });
    // Roll is a real <button> (not a <div onClick>). This is the
    // regression the ticket explicitly calls out.
    expect(roll.tagName.toLowerCase()).toBe('button');
    // tabindex not negative (default 0 is fine; explicit non-negative
    // is fine; -1 would pull Roll out of the tab cycle).
    const ti = roll.getAttribute('tabindex');
    if (ti !== null) {
      expect(Number(ti)).toBeGreaterThanOrEqual(0);
    }
    // Roll appears in document order alongside the other interactive
    // affordances (steppers, ally checkboxes). The exact index depends
    // on the prep panel's contents, but Roll must be present.
    expect(order).toContain(roll);
  });

  it('react sub-state (pass): Continue button is a real <button> in the tab cycle, after the prep flow', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          // Stat 18 vs DC 15 — guaranteed pass so we land on the
          // Continue button rather than the fail-choice pair.
          context={{ ...baseContext, stat: 18, availableAllies: [] }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);
      const continueBtn = screen.getByRole('button', { name: /^Continue$/ });
      expect(continueBtn.tagName.toLowerCase()).toBe('button');
      const ti = continueBtn.getAttribute('tabindex');
      if (ti !== null) {
        expect(Number(ti)).toBeGreaterThanOrEqual(0);
      }
      const screenEl = document.querySelector('[data-encounter-screen]') as HTMLElement | null;
      expect(screenEl).not.toBeNull();
      if (screenEl === null) return;
      const order = getInteractiveOrder(screenEl);
      expect(order).toContain(continueBtn);
    } finally {
      vi.useRealTimers();
    }
  });

  it('react sub-state (fail): Retry and Accept buttons are real <button>s in the tab cycle, in document order', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          // Stat 1 vs DC 15 — guaranteed fail so we land on Retry /
          // Accept setback rather than Continue.
          context={{ ...baseContext, stat: 1, availableAllies: [] }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);
      const retry = document.querySelector(
        '[data-fail-choice="retry"]',
      ) as HTMLButtonElement | null;
      const accept = document.querySelector(
        '[data-fail-choice="accept"]',
      ) as HTMLButtonElement | null;
      expect(retry).not.toBeNull();
      expect(accept).not.toBeNull();
      if (retry === null || accept === null) return;
      // Both choice affordances are real <button>s.
      expect(retry.tagName.toLowerCase()).toBe('button');
      expect(accept.tagName.toLowerCase()).toBe('button');
      // Neither has tabindex=-1.
      for (const el of [retry, accept]) {
        const ti = el.getAttribute('tabindex');
        if (ti !== null) {
          expect(Number(ti)).toBeGreaterThanOrEqual(0);
        }
      }
      const screenEl = document.querySelector('[data-encounter-screen]') as HTMLElement | null;
      expect(screenEl).not.toBeNull();
      if (screenEl === null) return;
      const order = getInteractiveOrder(screenEl);
      // Retry comes before Accept in document order — pinning this
      // matches the rendered "Burn another card to retry" / "Accept
      // setback" left-to-right read.
      const retryIdx = order.indexOf(retry);
      const acceptIdx = order.indexOf(accept);
      expect(retryIdx).toBeGreaterThanOrEqual(0);
      expect(acceptIdx).toBeGreaterThan(retryIdx);
    } finally {
      vi.useRealTimers();
    }
  });

  it('react sub-state (pass): pressing Enter on the focused Continue button activates it', async () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const onResolved = vi.fn();
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{ ...baseContext, stat: 18, availableAllies: [] }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={onResolved}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);
      const continueBtn = screen.getByRole('button', { name: /^Continue$/ });
      // Switch to real timers before driving userEvent — its
      // keyboard helper schedules on real Promise microtasks and
      // hangs under `vi.useFakeTimers`. The resolve animation has
      // already been advanced past at this point, so the rest of
      // the test no longer needs the fake clock.
      vi.useRealTimers();
      // Press Enter on the focused Continue button via userEvent.
      // The original version of this test called `fireEvent.click`
      // with a comment claiming jsdom synthesizes click from Enter
      // on native buttons — it does not. `userEvent.keyboard`
      // models that browser behaviour faithfully (keydown → click
      // on Enter for activatable elements), so this is the keyboard
      // path the test name promises.
      const user = userEvent.setup();
      continueBtn.focus();
      await user.keyboard('{Enter}');
      expect(onResolved).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EncounterScreen — non-check Sefirot (Malkuth, Kether)', () => {
  it('throws on Malkuth construction', () => {
    const orig = console.error;
    console.error = (..._args: unknown[]): void => undefined;
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result } = renderHook(() => useTurn({ initialState: state, rng }));
      expect(() =>
        render(
          <EncounterScreen
            context={{ ...baseContext, sefirah: 'malkuth' }}
            rng={rng}
            mode="hot-seat"
            turn={result.current}
            onResolved={vi.fn()}
          />,
        ),
      ).toThrow(/no stat check/);
    } finally {
      console.error = orig;
    }
  });
});

describe('EncounterScreen — embedded stat sheet', () => {
  it('renders compact stat sheet when player is supplied', () => {
    const state = makeChallengeState();
    const rng = seededRng(1);
    const { result } = renderHook(() => useTurn({ initialState: state, rng }));
    const player = makePlayer({
      id: state.activePlayerId,
      name: 'Andy',
      position: 'gevurah',
    });
    render(
      <EncounterScreen
        context={baseContext}
        rng={rng}
        mode="hot-seat"
        turn={result.current}
        onResolved={vi.fn()}
        player={player}
      />,
    );
    const sheet = document.querySelector('[data-stat-sheet]');
    expect(sheet).not.toBeNull();
    expect(sheet?.getAttribute('data-mode')).toBe('compact');
  });

  it('omits stat sheet when player is not supplied', () => {
    const state = makeChallengeState();
    const rng = seededRng(1);
    const { result } = renderHook(() => useTurn({ initialState: state, rng }));
    render(
      <EncounterScreen
        context={baseContext}
        rng={rng}
        mode="hot-seat"
        turn={result.current}
        onResolved={vi.fn()}
      />,
    );
    expect(document.querySelector('[data-stat-sheet]')).toBeNull();
  });
});

describe('EncounterScreen — Soul Door callout', () => {
  it('renders verbatim callout when soulDoorDelta is -2', () => {
    const state = makeChallengeState();
    const rng = seededRng(1);
    const { result } = renderHook(() => useTurn({ initialState: state, rng }));
    render(
      <EncounterScreen
        context={{ ...baseContext, soulDoorDelta: -2 }}
        rng={rng}
        mode="hot-seat"
        turn={result.current}
        onResolved={vi.fn()}
      />,
    );
    const callout = document.querySelector('[data-soul-door]');
    expect(callout).not.toBeNull();
    // Per design/soul-doors.md § 6: "DC X → X−2" template.
    expect(callout?.textContent).toBe('Soul Door open here: DC 15 → 13');
  });

  it('writes the whole sum when a shortcut and the Door both apply (#352)', () => {
    // "DC 15 → 16 (shortcut +3, Door −2)" read as if the Door had cost
    // the player a point. The sum shows the Door softening the shortcut.
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
      context: { ...baseContext, shortcut: true, soulDoorDelta: -2 },
    });
    expect(document.querySelector('[data-soul-door]')?.textContent).toBe(
      'Soul Door open here: DC 15 + 3 (shortcut) − 2 (Soul Door) = 16',
    );
    // The header gives the number the sum ends on, and leaves the
    // causes to the banner under it.
    const subtitle = document.querySelector('h2')?.nextElementSibling;
    expect(subtitle?.textContent).toMatch(/· DC 16$/);
  });

  it('names the shortcut in the header when no Door applies', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
      context: { ...baseContext, shortcut: true },
    });
    const subtitle = document.querySelector('h2')?.nextElementSibling;
    expect(subtitle?.textContent).toMatch(/· DC 18 \(shortcut \+3\)$/);
    expect(document.querySelector('[data-soul-door]')).toBeNull();
  });
});

describe('EncounterScreen — cumulative card-burn display', () => {
  it('shows "X cards burned, +Y modifier" after a failed retry', () => {
    vi.useFakeTimers();
    try {
      // Construct a state already in 'prep' with a preserved
      // pendingModifiers (simulating a post-failed-roll retry).
      const base = makeChallengeState();
      // Cards 0 and 1 were consumed by the failed roll, so only card 2
      // is still in hand (#344: in-hand pending entries are this round's
      // staged burns, not prior ones).
      const stateWithPending: GameState = {
        ...base,
        players: base.players.map((p) =>
          p.id === base.activePlayerId ? { ...p, hand: [2] as readonly number[] } : p,
        ),
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [0, 1] },
      };
      const rng = seededRng(1);
      const { result } = renderHook(() => useTurn({ initialState: stateWithPending, rng }));
      render(
        <EncounterScreen
          context={baseContext}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />,
      );
      const cumulative = document.querySelector('[data-cumulative-burns]');
      expect(cumulative).not.toBeNull();
      // 2 cards × 3 = +6 modifier.
      expect(cumulative?.textContent).toMatch(/2 cards burned/);
      expect(cumulative?.textContent).toMatch(/\+6/);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EncounterScreen — prefers-reduced-motion respect', () => {
  /**
   * Code-review fix (E3, #228): the 800ms `setTimeout` that gates the
   * resolve→react sub-state transition fired unconditionally, leaving
   * players with `prefers-reduced-motion: reduce` stuck on a static
   * "Rolling…" screen for 800ms with no visible animation. The fix
   * checks `window.matchMedia('(prefers-reduced-motion: reduce)')` at
   * Roll time and uses a near-zero (50ms) delay so motion-sensitive
   * users see the result immediately. Mirrors `D20Roll`'s no-animation
   * branch.
   */
  function withReducedMotion(reduce: boolean): () => void {
    const original = window.matchMedia;
    window.matchMedia = ((query: string): MediaQueryList => {
      const matches = reduce && query === '(prefers-reduced-motion: reduce)';
      return {
        matches,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: (): boolean => false,
      } as unknown as MediaQueryList;
    }) as typeof window.matchMedia;
    return (): void => {
      window.matchMedia = original;
    };
  }

  it('flips to react sub-state within one tick when prefers-reduced-motion is reduce', () => {
    vi.useFakeTimers();
    const restore = withReducedMotion(true);
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{ ...baseContext, stat: 18 }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      // Advance past the reduced-motion delay (50ms) but well short of
      // the standard 800ms — only a reduced-motion-aware setTimeout
      // can fire here.
      act(() => {
        vi.advanceTimersByTime(60);
      });
      rerender();
      view.rerender(<Wrapper />);
      const screenEl = document.querySelector('[data-encounter-screen]');
      expect(screenEl?.getAttribute('data-encounter-sub-phase')).toBe('react');
    } finally {
      vi.useRealTimers();
      restore();
    }
  });

  it('keeps the 800ms delay when prefers-reduced-motion is not set', () => {
    // Control: confirm that without reduced-motion, the resolve sub-
    // state is still visible at 60ms (i.e. we didn't accidentally
    // shorten the animation for everyone).
    vi.useFakeTimers();
    const restore = withReducedMotion(false);
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{ ...baseContext, stat: 18 }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(60);
      });
      rerender();
      view.rerender(<Wrapper />);
      const screenEl = document.querySelector('[data-encounter-screen]');
      // Engine moved to react synchronously inside prep-confirm, but
      // the UI lag flag keeps uiSubPhase at 'resolve' during the
      // animation window.
      expect(screenEl?.getAttribute('data-encounter-sub-phase')).toBe('resolve');
    } finally {
      vi.useRealTimers();
      restore();
    }
  });
});

/**
 * Avatar verdict + player-response copy (#277). The parent
 * EncounterScreen picks a variant via the seeded rng and stores it
 * in component state; PrepPanel renders the player-response above
 * the Roll button (`[data-player-response]`) and ReactPanel renders
 * the avatar's verdict in `[data-avatar-verdict]` with the avatar
 * name in `[data-avatar-name]`.
 *
 * Pinning data → DOM mapping for 3 Sefirot × 3 signs (Hermes/Hod ×
 * Aries pass; Aphrodite/Netzach × Pisces pass; Ares/Gevurah ×
 * Capricorn fail). A custom rng that always returns the lower bound
 * makes the picker pick variant 0, which we can pin against the
 * data file.
 */
describe('EncounterScreen — avatar verdict + player-response (#277)', () => {
  // Custom rng that always picks variant 0 from any range, but
  // returns 20 for d20 calls (so the pre-roll passes with stat 18).
  // The picker uses `int(0, length-1)`; rollCheck uses `d20()`.
  function makePinningRng(d20: number): {
    int: (min: number, max: number) => number;
    d20: () => number;
  } {
    return {
      int: (min: number, _max: number): number => min,
      d20: (): number => d20,
    };
  }

  // #354: the verdict is spoken once, in the DialogueLine. The portrait
  // carries no caption in the result state.
  function expectVerdictShownOnce(fragment: string): void {
    const text = document.body.textContent ?? '';
    expect(text.split(fragment).length - 1).toBe(1);
    expect(document.querySelector('[data-avatar-caption]')).toBeNull();
  }

  it('renders Hermes verdict for Hod × Aries pass', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = makePinningRng(20);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{
            sefirah: 'hod',
            stat: 18,
            statLabel: 'Intellect',
            availableAllies: [],
            availableCardBurns: 0,
            availableSparkBurns: 0,
            playerSign: 'aries',
          }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      // Advance past framing animation so player-response dialogue line renders.
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      rerender();
      view.rerender(<Wrapper />);
      // Player-response renders in prep, picked from variant 0.
      const prepResponse = document.querySelector('[data-player-response]');
      expect(prepResponse?.textContent).toContain('Just say what you mean, messenger.');

      // Roll → resolve animation → react reveal.
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);

      const verdict = document.querySelector('[data-avatar-verdict]');
      const avatarName = document.querySelector('[data-avatar-name]');
      expect(avatarName?.textContent).toBe('Hermes:');
      expect(verdict?.textContent).toContain('You charged the answer like a ram');
      expectVerdictShownOnce('You charged the answer like a ram');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders Aphrodite verdict for Netzach × Pisces pass', () => {
    vi.useFakeTimers();
    try {
      const base = makeFullGame({ playerCount: 2, seed: 1 });
      const activeIdx = base.players.findIndex((p) => p.id === base.activePlayerId);
      const players = base.players.map((p, idx) =>
        idx === activeIdx
          ? { ...p, position: 'netzach' as const, stats: { ...p.stats, passion: 18 } }
          : p,
      );
      const state: GameState = {
        ...base,
        players,
        phase: 'challenge',
        challengeSubPhase: 'prep',
        pendingModifiers: EMPTY_PENDING_MODIFIERS,
        lastOutcome: undefined,
      };
      const rng = makePinningRng(20);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{
            sefirah: 'netzach',
            stat: 18,
            statLabel: 'Passion',
            availableAllies: [],
            availableCardBurns: 0,
            availableSparkBurns: 0,
            playerSign: 'pisces',
          }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      rerender();
      view.rerender(<Wrapper />);
      const prepResponse = document.querySelector('[data-player-response]');
      expect(prepResponse?.textContent).toContain("I'm in the want already, Aphrodite.");

      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);

      const verdict = document.querySelector('[data-avatar-verdict]');
      const avatarName = document.querySelector('[data-avatar-name]');
      expect(avatarName?.textContent).toBe('Aphrodite:');
      expect(verdict?.textContent).toContain('You let the want come through you');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders Ares fail verdict for Gevurah × Capricorn fail', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = makePinningRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          // Stat 1 vs DC 15 — guaranteed fail.
          context={{
            sefirah: 'gevurah',
            stat: 1,
            statLabel: 'Strength',
            availableAllies: [],
            availableCardBurns: 0,
            availableSparkBurns: 0,
            playerSign: 'capricorn',
          }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      rerender();
      view.rerender(<Wrapper />);
      const prepResponse = document.querySelector('[data-player-response]');
      expect(prepResponse?.textContent).toContain('Give me the spec, Ares.');

      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);

      const verdict = document.querySelector('[data-avatar-verdict]');
      const avatarName = document.querySelector('[data-avatar-name]');
      expect(avatarName?.textContent).toBe('Ares:');
      expect(verdict?.textContent).toContain('You planned the discipline.');
      expectVerdictShownOnce('You planned the discipline.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves player-response text across react-retry (#277 review-driven)', () => {
    // The player-response is picked once via lazy useState initializer
    // with no setter — it must NOT re-pick when the engine loops back
    // to prep on retry. Only the avatar verdict re-picks (a fresh roll
    // gets a fresh verdict). Pinning this design-by-construction
    // guarantee so a future refactor that adds a setter would surface.
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = makePinningRng(1); // d20=1 → fail
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{
            sefirah: 'gevurah',
            stat: 1,
            statLabel: 'Strength',
            availableAllies: [],
            availableCardBurns: 1, // #345: Retry is hidden with nothing to burn
            availableSparkBurns: 0,
            playerSign: 'capricorn',
          }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      // Advance past framing so player-response dialogue line renders.
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      rerender();
      view.rerender(<Wrapper />);
      const responseBefore = document.querySelector('[data-player-response]')?.textContent?.trim();
      expect(responseBefore).toBeTruthy();

      // Roll → fail → react sub-state.
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);

      // Click Retry → engine goes react → prep.
      const retryBtn = document.querySelector('[data-fail-choice="retry"]');
      if (!(retryBtn instanceof HTMLButtonElement)) {
        throw new Error('expected retry button to be present');
      }
      act(() => {
        fireEvent.click(retryBtn);
      });
      rerender();
      view.rerender(<Wrapper />);
      // Advance past framing again so player-response dialogue line renders after retry.
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      rerender();
      view.rerender(<Wrapper />);

      const responseAfter = document.querySelector('[data-player-response]')?.textContent?.trim();
      expect(responseAfter).toBe(responseBefore);
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back to placeholder when context has no playerSign', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          // No playerSign — demo / test harness path.
          context={{ ...baseContext, stat: 18, availableAllies: [] }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      // No player-response in prep when sign is absent.
      expect(document.querySelector('[data-player-response]')).toBeNull();

      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);

      const verdict = document.querySelector('[data-avatar-verdict]');
      expect(verdict?.textContent).toBe('The gate considers you.');
      expect(document.querySelector('[data-avatar-name]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

/**
 * #315 — Sefirah-themed dramatic frame. The Encounter modal becomes
 * theatre: per-Sefirah colour framing, an avatar portrait, dramatized
 * stat readout, d20-shaped roll button, staged verdict reveal, and
 * Soul-Door sign-glyph payoff. These tests pin the contract — colour
 * tokens flow from the challenged Sefirah, the new sub-components
 * mount in the right sub-states, the d20 button replaces the
 * rectangular Roll, and reduced-motion flattens the staging.
 */
describe('EncounterScreen — Sefirah-themed dramatic frame (#315)', () => {
  it('frame carries the challenged Sefirah key as a data attribute', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const frame = document.querySelector('[data-encounter-screen]');
    // Gevurah is the default test challenge; the data attribute lets
    // both tests and CSS variants key off the Sefirah without parsing
    // the title string.
    expect(frame?.getAttribute('data-sefirah')).toBe('gevurah');
  });

  it('frame applies Gevurah glow shadow when challenging Gevurah', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const frame = document.querySelector('[data-encounter-screen]');
    // The frame's shadow class is the per-Sefirah glow token from
    // tailwind.config.ts. We pin the class string directly because
    // jsdom doesn't resolve Tailwind's compiled `box-shadow` recipe.
    expect(frame?.className).toMatch(/shadow-glow-gevurah/);
  });

  it.each<{ sefirah: 'chesed' | 'hod' | 'yesod'; dc: number }>([
    { sefirah: 'chesed', dc: 13 },
    { sefirah: 'hod', dc: 12 },
    { sefirah: 'yesod', dc: 12 },
  ])('frame glow follows the challenged Sefirah ($sefirah)', ({ sefirah, dc }) => {
    const state = makeChallengeState();
    // Override player position so the shared fixture's stat lookups stay valid;
    // EncounterScreen reads `context.sefirah`, not state.position, but the data
    // shape lets either drive the test.
    renderEncounter({
      mode: 'hot-seat',
      initialState: state,
      context: {
        ...baseContext,
        sefirah,
        statLabel: 'Stat',
      },
    });
    const frame = document.querySelector('[data-encounter-screen]');
    expect(frame?.getAttribute('data-sefirah')).toBe(sefirah);
    expect(frame?.className).toMatch(new RegExp(`shadow-glow-${sefirah}`));
    // Sanity: the modal is still showing the right DC for that Sefirah,
    // so we know we're testing the right challenge target.
    expect(document.body.textContent).toContain(`DC ${dc}`);
  });

  it('renders the stage-size avatar portrait in prep (post-#479)', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const portrait = document.querySelector('[data-avatar-portrait]');
    expect(portrait).not.toBeNull();
    // Post-#479: prep promotes the avatar to stage size and renders
    // the commissioned portrait image (#476) instead of the Hebrew
    // letter placeholder. The header's small avatar is suppressed in
    // prep so the stage portrait is the sole `[data-avatar-portrait]`.
    expect(portrait?.getAttribute('data-sefirah')).toBe('gevurah');
    expect(portrait?.getAttribute('data-avatar-size')).toBe('stage');
    expect(portrait?.querySelector('[data-avatar-portrait-image]')).not.toBeNull();
  });

  it('renders d20 roll button (not a rectangular Roll) in prep', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    // The new dramatic frame replaces the rectangular Roll with a
    // d20-shaped button. The token's icon stays inside the button so
    // the click target is a real <button> for accessibility.
    const rollBtn = document.querySelector('[data-action="roll"]');
    expect(rollBtn).not.toBeNull();
    // The button hosts the existing D20 token (data-token="d20")
    // either directly as a child SVG or inside a roll wrapper.
    const d20 = rollBtn?.querySelector('[data-token="d20"]');
    expect(d20).not.toBeNull();
  });

  it('renders the dramatized stat readout with icon + display number', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const readout = document.querySelector('[data-stat-readout]');
    expect(readout).not.toBeNull();
    // The icon lives inside the readout (large size pinned via class).
    expect(readout?.querySelector('svg')).not.toBeNull();
    // Stat number renders inside [data-stat-readout-value], font-display.
    const value = readout?.querySelector('[data-stat-readout-value]');
    expect(value?.textContent).toMatch(/12/);
    expect(value?.className).toMatch(/font-display/);
  });

  it('projected total updates as ally is staged', () => {
    const state = makeChallengeState();
    renderEncounter({
      mode: 'hot-seat',
      initialState: state,
    });
    const before = document.querySelector('[data-projected-total]')?.textContent?.trim();
    expect(before).toMatch(/12 vs DC 15/);
    // Toggle ally1 (stat 10 → assist +5). Projected total should rise to 17.
    const ally1 = document.querySelector('[data-ally="ally1"] input') as HTMLInputElement;
    act(() => {
      fireEvent.click(ally1);
    });
    const after = document.querySelector('[data-projected-total]')?.textContent?.trim();
    expect(after).toMatch(/17 vs DC 15/);
  });

  it('verdict reveal carries pass / fail data attribute distinct from outcome string', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      // Stat 18 + Gevurah DC 15 — most rolls pass.
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{ ...baseContext, stat: 18 }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);
      const reveal = document.querySelector('[data-verdict-reveal]');
      expect(reveal).not.toBeNull();
      // The reveal pins pass/fail explicitly — visual stages branch
      // off this attribute (gold sparkle for pass, red separation
      // for fail).
      expect(reveal?.getAttribute('data-verdict')).toMatch(/^(pass|fail)$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('soul-door callout shows the player sign glyph alongside the existing banner', () => {
    const state = makeChallengeState();
    renderEncounter({
      mode: 'hot-seat',
      initialState: state,
      context: {
        ...baseContext,
        soulDoorDelta: -2,
        playerSign: 'aries',
      },
    });
    // Original red banner remains.
    const banner = document.querySelector('[data-soul-door]');
    expect(banner).not.toBeNull();
    // New: sign-glyph + payoff copy. The glyph is the Aries symbol ♈
    // (from data/zodiac-signs.ts) and the copy reads "Your Star opens
    // this gate." per the ticket.
    const signCallout = document.querySelector('[data-soul-door-sign]');
    expect(signCallout).not.toBeNull();
    expect(signCallout?.textContent).toMatch(/♈/);
    expect(document.body.textContent).toMatch(/Your Star opens this gate/);
  });

  it('reduced-motion: d20 settles without tumble (no `rolling=true` after 50ms)', () => {
    vi.useFakeTimers();
    const restore = ((): (() => void) => {
      const original = window.matchMedia;
      window.matchMedia = ((query: string): MediaQueryList => {
        const matches = query === '(prefers-reduced-motion: reduce)';
        return {
          matches,
          media: query,
          onchange: null,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: (): boolean => false,
        } as unknown as MediaQueryList;
      }) as typeof window.matchMedia;
      return (): void => {
        window.matchMedia = original;
      };
    })();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{ ...baseContext, stat: 18 }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      // Past the reduced-motion 50ms but well short of the 800ms
      // standard tumble. Under reduced-motion, the d20 must already
      // be settled (rolling=false) and the verdict reveal must
      // already be visible.
      act(() => {
        vi.advanceTimersByTime(60);
      });
      rerender();
      view.rerender(<Wrapper />);
      const screenEl = document.querySelector('[data-encounter-screen]');
      expect(screenEl?.getAttribute('data-encounter-sub-phase')).toBe('react');
      // The verdict reveal in react sub-state should be flagged for
      // reduced-motion via a stable attribute that CSS reads.
      const reveal = document.querySelector('[data-verdict-reveal]');
      expect(reveal?.getAttribute('data-reduced-motion')).toBe('true');
    } finally {
      vi.useRealTimers();
      restore();
    }
  });
});

/**
 * Re-skinned prep stage (#479) — avatar leads, modifier UI is
 * subordinate. These tests pin the new layout contract:
 *
 *   - Prep renders a `[data-encounter-prep-stage]` section that
 *     hosts the stage-size avatar plus the trial-framing line.
 *   - The framing line precedes the modifier panel in DOM order
 *     so the avatar's voice is what the player reads first.
 *   - Sefirot with a shipped per-Sefirah mechanic (#353 Hod,
 *     #354 Yesod) get a "Twist" banner naming the rule;
 *     Sefirot without a shipped mechanic do not.
 *   - Resolve / react sub-states keep the small header avatar
 *     so its breath halo doesn't reset between them.
 */
describe('EncounterScreen — re-skinned prep stage (#479)', () => {
  it('renders the prep stage section with framing line above the modifier panel', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const stage = document.querySelector('[data-encounter-prep-stage]');
    const framing = document.querySelector('[data-encounter-framing]');
    const prepPanel = document.querySelector('[data-encounter-prep]');
    expect(stage).not.toBeNull();
    expect(framing).not.toBeNull();
    expect(prepPanel).not.toBeNull();
    if (framing === null || prepPanel === null) return;
    // The framing line must precede the modifier panel in DOM order
    // so the avatar's voice reads first; `compareDocumentPosition`
    // returning DOCUMENT_POSITION_FOLLOWING (4) means `framing`
    // comes before `prepPanel`.
    const relation = framing.compareDocumentPosition(prepPanel);
    expect(relation & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('framing line carries the per-Sefirah copy from data/pantheons/greco-roman/framing.ts', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const framing = document.querySelector('[data-encounter-framing]');
    // Gevurah's placeholder framing line names Ares — pin the avatar
    // name as the cheap canary that the right matrix entry rendered.
    // Full copy assertions belong in the framing.ts unit tests (#478).
    expect(framing?.textContent).toMatch(/Ares/);
  });

  it('renders Twist banner for Hod (Word-Match shipped via #353)', () => {
    const state = makeChallengeState();
    const activeIdx = state.players.findIndex((p) => p.id === state.activePlayerId);
    const players = state.players.map((p, idx) =>
      idx === activeIdx ? { ...p, position: 'hod' as const } : p,
    );
    renderEncounter({
      mode: 'hot-seat',
      initialState: { ...state, players },
      context: { ...baseContext, sefirah: 'hod', stat: 12 },
    });
    const twist = document.querySelector('[data-encounter-twist]');
    expect(twist).not.toBeNull();
    expect(twist?.textContent).toMatch(/Hermes/);
  });

  it('renders Twist banner for Yesod (Dream-Peek shipped via #354)', () => {
    const state = makeChallengeState();
    const activeIdx = state.players.findIndex((p) => p.id === state.activePlayerId);
    const players = state.players.map((p, idx) =>
      idx === activeIdx ? { ...p, position: 'yesod' as const } : p,
    );
    renderEncounter({
      mode: 'hot-seat',
      initialState: { ...state, players },
      context: { ...baseContext, sefirah: 'yesod', stat: 12 },
    });
    const twist = document.querySelector('[data-encounter-twist]');
    expect(twist).not.toBeNull();
    expect(twist?.textContent).toMatch(/Selene/);
  });

  it('omits Twist banner for Sefirot without a shipped per-Sefirah mechanic', () => {
    // Default fixture is Gevurah — burn-cost-before-attempt mechanic
    // is documented in design/per-sefirah-mechanics.md but tracked
    // under Epic #475 and not yet shipped, so no Twist banner here.
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    expect(document.querySelector('[data-encounter-twist]')).toBeNull();
  });

  it('suppresses the small header avatar in prep (stage avatar is the only one)', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const portraits = document.querySelectorAll('[data-avatar-portrait]');
    // One portrait — the stage avatar inside the prep stage section.
    expect(portraits.length).toBe(1);
    expect(portraits[0]?.getAttribute('data-avatar-size')).toBe('stage');
  });

  // #482: framing-complete signal. The prep stage exposes a
  // `data-framing-complete` attribute that flips from "false" to
  // "true" when `RevealLine` finishes the staggered reveal. Future
  // polish can gate the d20 button on it; for now the wire is just
  // observable so the contract is end-to-end testable.
  it('exposes data-framing-complete=false on initial prep mount', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChallengeState(),
    });
    const stage = document.querySelector('[data-encounter-prep-stage]');
    expect(stage?.getAttribute('data-framing-complete')).toBe('false');
  });

  it('flips data-framing-complete to true after the RevealLine timer fires', () => {
    vi.useFakeTimers();
    try {
      renderEncounter({
        mode: 'hot-seat',
        initialState: makeChallengeState(),
      });
      const stage = document.querySelector('[data-encounter-prep-stage]');
      expect(stage?.getAttribute('data-framing-complete')).toBe('false');
      // The placeholder framing line for Gevurah ("Ares names the
      // cost. Pay in strength, or be sent back the way you came.")
      // is 13 words. With default 40ms stagger, the last word starts
      // at 12 × 40 = 480ms; with 320ms keyframe duration, completion
      // fires at 800ms. Advance well past that.
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      const stageAfter = document.querySelector('[data-encounter-prep-stage]');
      expect(stageAfter?.getAttribute('data-framing-complete')).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EncounterScreen — avatar pose transitions (#21)', () => {
  it('stage portrait has pose="speaking" on initial prep mount (framing not yet complete)', () => {
    vi.useFakeTimers();
    try {
      renderEncounter({ mode: 'hot-seat', initialState: makeChallengeState() });
      // Initial mount: framing not complete → derivePose('prep', false, null) = 'speaking'
      const portrait = document.querySelector('[data-avatar-portrait][data-avatar-size="stage"]');
      expect(portrait?.getAttribute('data-avatar-pose')).toBe('speaking');
    } finally {
      vi.useRealTimers();
    }
  });

  it('stage portrait switches to pose="idle" once the framing reveal completes', () => {
    vi.useFakeTimers();
    try {
      renderEncounter({ mode: 'hot-seat', initialState: makeChallengeState() });
      // Advance past the full reveal duration — see framing-complete test above.
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      // derivePose('prep', true, null) = 'idle'
      const portrait = document.querySelector('[data-avatar-portrait][data-avatar-size="stage"]');
      expect(portrait?.getAttribute('data-avatar-pose')).toBe('idle');
    } finally {
      vi.useRealTimers();
    }
  });

  it('portrait has pose="watching" during the resolve animation', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={{ ...baseContext, stat: 18 }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      rerender();
      view.rerender(<Wrapper />);
      // derivePose('resolve', *, null) = 'watching'
      const portrait = document.querySelector('[data-avatar-portrait]');
      expect(portrait?.getAttribute('data-avatar-pose')).toBe('watching');
    } finally {
      vi.useRealTimers();
    }
  });

  it('portrait has pose="pass" after a passing roll resolves', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          // Stat 18 vs DC 15 — guaranteed pass.
          context={{ ...baseContext, stat: 18, availableAllies: [] }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);
      // derivePose('react', *, { pass: true }) = 'pass'
      const portrait = document.querySelector('[data-avatar-portrait]');
      expect(portrait?.getAttribute('data-avatar-pose')).toBe('pass');
    } finally {
      vi.useRealTimers();
    }
  });

  it('portrait has pose="fail" after a failing roll resolves', () => {
    vi.useFakeTimers();
    try {
      const state = makeChallengeState();
      const rng = seededRng(1);
      const { result, rerender } = renderHook(() => useTurn({ initialState: state, rng }));
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          // Stat 1 vs DC 15 — guaranteed fail.
          context={{ ...baseContext, stat: 1, availableAllies: [] }}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
        />
      );
      const view = render(<Wrapper />);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      view.rerender(<Wrapper />);
      // derivePose('react', *, { pass: false }) = 'fail'
      const portrait = document.querySelector('[data-avatar-portrait]');
      expect(portrait?.getAttribute('data-avatar-pose')).toBe('fail');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EncounterScreen — burn-discard picker (#286)', () => {
  /**
   * The picker appears when the player has staged card burns AND still has
   * cards in hand. They must select a card and confirm before the roll fires.
   */

  function makePickerState(): GameState {
    const base = makeFullGame({ playerCount: 2, seed: 1 });
    const activeIdx = base.players.findIndex((p) => p.id === base.activePlayerId);
    const players = base.players.map((p, idx) =>
      idx === activeIdx
        ? {
            ...p,
            position: 'gevurah' as const,
            hand: [0, 1] as readonly number[],
            sparksHeld: new Set(['chesed']) as ReadonlySet<'chesed'>,
            stats: { ...p.stats, strength: 6 },
          }
        : p,
    );
    return {
      ...base,
      players,
      phase: 'challenge',
      challengeSubPhase: 'prep',
      pendingModifiers: EMPTY_PENDING_MODIFIERS,
      lastOutcome: undefined,
      encounter: { sefirah: 'gevurah', seed: 42, retryCount: 0 },
    };
  }

  const pickerContext: ChallengeContext = {
    sefirah: 'gevurah',
    stat: 6,
    statLabel: 'strength',
    availableCardBurns: 2,
    availableSparkBurns: 1,
  };

  it('picker is hidden before Roll is clicked', () => {
    const state = makePickerState();
    const rng = seededRng(1);
    const { result } = renderHook(() => useTurn({ initialState: state, rng }));
    const player = state.players.find((p) => p.id === state.activePlayerId);
    if (!player) throw new Error('test setup: active player missing');
    render(
      <EncounterScreen
        context={pickerContext}
        rng={rng}
        mode="hot-seat"
        turn={result.current}
        onResolved={vi.fn()}
        player={player}
      />,
    );
    expect(document.querySelector('[data-burn-discard-picker]')).toBeNull();
    expect(screen.getByRole('button', { name: /^Roll$/ })).toBeInTheDocument();
  });

  it('picker appears when Roll is clicked after staging a card burn', () => {
    vi.useFakeTimers();
    try {
      const state = makePickerState();
      const rng = seededRng(1);
      const { result, rerender: rerenderHook } = renderHook(() =>
        useTurn({ initialState: state, rng }),
      );
      const player = state.players.find((p) => p.id === state.activePlayerId);
      if (!player) throw new Error('test setup: active player missing');
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={pickerContext}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
          player={player}
        />
      );
      const view = render(<Wrapper />);
      const rerender = (): void => {
        rerenderHook();
        view.rerender(<Wrapper />);
      };

      // Stage one card burn.
      act(() => {
        fireEvent.click(
          document.querySelector(
            '[data-stepper="cardBurns"] button:last-of-type',
          ) as HTMLButtonElement,
        );
      });
      rerender();

      // Click Roll — picker should appear, Roll button hidden.
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      rerender();

      expect(document.querySelector('[data-burn-discard-picker]')).not.toBeNull();
      // The Roll button stays rendered but has no handler — clicking it again
      // must not close the picker (the picker heading is still present).
      expect(screen.getByText('Choose a card to release')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('selecting a card shows the card name and confirm button', () => {
    vi.useFakeTimers();
    try {
      const state = makePickerState();
      const rng = seededRng(1);
      const { result, rerender: rerenderHook } = renderHook(() =>
        useTurn({ initialState: state, rng }),
      );
      const player = state.players.find((p) => p.id === state.activePlayerId);
      if (!player) throw new Error('test setup: active player missing');
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={pickerContext}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
          player={player}
        />
      );
      const view = render(<Wrapper />);
      const rerender = (): void => {
        rerenderHook();
        view.rerender(<Wrapper />);
      };

      // Stage burn → Roll → picker open.
      act(() => {
        fireEvent.click(
          document.querySelector(
            '[data-stepper="cardBurns"] button:last-of-type',
          ) as HTMLButtonElement,
        );
      });
      rerender();
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      rerender();

      // Confirm button not yet visible.
      expect(screen.queryByRole('button', { name: /Release this card/ })).toBeNull();

      // Click the first card in the picker (arcanum 0 = The Fool).
      const pickerEl = document.querySelector('[data-burn-discard-picker]');
      if (!pickerEl) throw new Error('picker not found');
      const firstCard = pickerEl.querySelector('[data-arcanum="0"]') as HTMLButtonElement;
      act(() => {
        fireEvent.click(firstCard);
      });
      rerender();

      // Card name and confirm button should now be visible.
      expect(screen.getByText(/The Fool.*confirm release/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Release this card/ })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('confirming the discard closes the picker and the roll proceeds to resolve', () => {
    vi.useFakeTimers();
    try {
      const state = makePickerState();
      const rng = seededRng(1);
      const { result, rerender: rerenderHook } = renderHook(() =>
        useTurn({ initialState: state, rng }),
      );
      const player = state.players.find((p) => p.id === state.activePlayerId);
      if (!player) throw new Error('test setup: active player missing');
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={pickerContext}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
          player={player}
        />
      );
      const view = render(<Wrapper />);
      const rerender = (): void => {
        rerenderHook();
        view.rerender(<Wrapper />);
      };

      // Stage burn → Roll → picker open.
      act(() => {
        fireEvent.click(
          document.querySelector(
            '[data-stepper="cardBurns"] button:last-of-type',
          ) as HTMLButtonElement,
        );
      });
      rerender();
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      rerender();

      // Select card then confirm.
      const pickerEl = document.querySelector('[data-burn-discard-picker]');
      if (!pickerEl) throw new Error('picker not found');
      act(() => {
        fireEvent.click(pickerEl.querySelector('[data-arcanum="0"]') as HTMLButtonElement);
      });
      rerender();
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /Release this card/ }));
      });
      rerender();

      // Picker gone; roll should be in flight (resolve sub-phase or sub-state heading).
      expect(document.querySelector('[data-burn-discard-picker]')).toBeNull();
      // The component transitions to the resolve animation — sub-phase attribute updates.
      const screenEl = document.querySelector('[data-encounter-screen]');
      expect(screenEl?.getAttribute('data-encounter-sub-phase')).not.toBe('prep');
    } finally {
      vi.useRealTimers();
    }
  });

  it('re-selecting a different card before confirming changes the selection', () => {
    vi.useFakeTimers();
    try {
      const state = makePickerState();
      const rng = seededRng(1);
      const { result, rerender: rerenderHook } = renderHook(() =>
        useTurn({ initialState: state, rng }),
      );
      const player = state.players.find((p) => p.id === state.activePlayerId);
      if (!player) throw new Error('test setup: active player missing');
      const Wrapper = (): JSX.Element => (
        <EncounterScreen
          context={pickerContext}
          rng={rng}
          mode="hot-seat"
          turn={result.current}
          onResolved={vi.fn()}
          player={player}
        />
      );
      const view = render(<Wrapper />);
      const rerender = (): void => {
        rerenderHook();
        view.rerender(<Wrapper />);
      };

      // Stage burn → Roll → picker open.
      act(() => {
        fireEvent.click(
          document.querySelector(
            '[data-stepper="cardBurns"] button:last-of-type',
          ) as HTMLButtonElement,
        );
      });
      rerender();
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      rerender();

      const pickerEl = document.querySelector('[data-burn-discard-picker]');
      if (!pickerEl) throw new Error('picker not found');

      // Select arcanum 0.
      act(() => {
        fireEvent.click(pickerEl.querySelector('[data-arcanum="0"]') as HTMLButtonElement);
      });
      rerender();
      expect(screen.getByText(/The Fool.*confirm release/i)).toBeInTheDocument();

      // Re-select arcanum 1 — selection should switch.
      act(() => {
        fireEvent.click(pickerEl.querySelector('[data-arcanum="1"]') as HTMLButtonElement);
      });
      rerender();
      // arcanum 1 = The Magician
      expect(screen.getByText(/The Magician.*confirm release/i)).toBeInTheDocument();
      expect(screen.queryByText(/The Fool.*confirm release/i)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EncounterScreen — Chesed gift prep UI (#332)', () => {
  const chesedContext: ChallengeContext = {
    sefirah: 'chesed',
    stat: 10,
    statLabel: 'Lovingkindness',
    availableAllies: [{ id: 'p2', name: 'Player 2', stat: 8 }],
    availableCardBurns: 3,
    availableSparkBurns: 0,
  };

  function makeChesedChallengeState(): GameState {
    const base = makeFullGame({ playerCount: 2, seed: 1 });
    const activeIdx = base.players.findIndex((p) => p.id === base.activePlayerId);
    const players = base.players.map((p, idx) =>
      idx === activeIdx
        ? {
            ...p,
            position: 'chesed' as const,
            hand: [1, 2, 3] as readonly number[],
            stats: { ...p.stats, lovingkindness: 10 },
          }
        : { ...p, position: 'chesed' as const },
    );
    return {
      ...base,
      players,
      phase: 'challenge',
      challengeSubPhase: 'prep',
      pendingModifiers: EMPTY_PENDING_MODIFIERS,
      lastOutcome: undefined,
      encounter: { sefirah: 'chesed', seed: 1, retryCount: 0 },
    };
  }

  it('renders gift fieldset in prep when player has cards', () => {
    renderEncounter({
      mode: 'hot-seat',
      initialState: makeChesedChallengeState(),
      context: chesedContext,
    });
    expect(document.querySelector('[data-modifier="gift-card"]')).not.toBeNull();
  });

  it('shows empty-hand message when player has no cards at Chesed', () => {
    const base = makeChesedChallengeState();
    const activeIdx = base.players.findIndex((p) => p.id === base.activePlayerId);
    const players = base.players.map((p, idx) =>
      idx === activeIdx ? { ...p, hand: [] as readonly number[] } : p,
    );
    renderEncounter({
      mode: 'hot-seat',
      initialState: { ...base, players },
      context: { ...chesedContext, availableCardBurns: 0 },
    });
    expect(document.querySelector('[data-modifier="gift-card"]')).not.toBeNull();
    expect(screen.getByText(/Chesed asks nothing/i)).toBeInTheDocument();
  });

  it('does not offer a card a setback returned this turn as a gift (#347)', () => {
    const base = makeChesedChallengeState();
    renderEncounter({
      mode: 'hot-seat',
      initialState: { ...base, setbackCardsThisTurn: [2] },
      context: { ...chesedContext, availableCardBurns: 2 },
    });
    fireEvent.click(screen.getByRole('button', { name: /add a gift/i }));
    const picker = screen.getByLabelText('Select a card to gift');
    expect(picker.querySelectorAll('[data-card-slot]')).toHaveLength(2);
    expect(picker.querySelector('[data-arcanum="2"]')).toBeNull();
  });

  it('shows the empty-hand message when the only card is one a setback returned (#347)', () => {
    const base = makeChesedChallengeState();
    const activeIdx = base.players.findIndex((p) => p.id === base.activePlayerId);
    const players = base.players.map((p, idx) =>
      idx === activeIdx ? { ...p, hand: [2] as readonly number[] } : p,
    );
    renderEncounter({
      mode: 'hot-seat',
      initialState: { ...base, players, setbackCardsThisTurn: [2] },
      context: { ...chesedContext, availableCardBurns: 0 },
    });
    expect(screen.getByText(/Chesed asks nothing/i)).toBeInTheDocument();
  });

  it('does not offer a card already staged as a gift, and keeps the staged list (#347)', () => {
    // The only card is promised to the ally: nothing left to pick, but
    // the staged gift must stay visible and removable.
    const base = makeChesedChallengeState();
    const activeIdx = base.players.findIndex((p) => p.id === base.activePlayerId);
    const ally = base.players.find((_, idx) => idx !== activeIdx);
    const players = base.players.map((p, idx) =>
      idx === activeIdx ? { ...p, hand: [1] as readonly number[] } : p,
    );
    renderEncounter({
      mode: 'hot-seat',
      initialState: {
        ...base,
        players,
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          giftCards: [{ arcanum: 1, recipientId: ally?.id ?? '' }],
        },
      },
      context: { ...chesedContext, availableCardBurns: 1 },
    });
    expect(screen.queryByText(/Chesed asks nothing/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /add a gift/i }));
    const picker = screen.getByLabelText('Select a card to gift');
    expect(picker.querySelectorAll('[data-card-slot]')).toHaveLength(0);
  });

  it('shows shell-blocked message when Shell of Chesed (Hoarding) is active', () => {
    const base = makeChesedChallengeState();
    renderEncounter({
      mode: 'hot-seat',
      initialState: { ...base, shells: { ...base.shells, chesed: 'active' as const } },
      context: chesedContext,
    });
    expect(document.querySelector('[data-shell-blocked]')).not.toBeNull();
  });
});

describe('EncounterScreen — Chesed hoarding-fail react UI (#332)', () => {
  // stat=1 vs Chesed DC 13 → guaranteed fail → hoardingFail triggered
  // because makeChesedChallengeState sets encounter + non-empty hand + no gifts.
  const hoardingContext: ChallengeContext = {
    sefirah: 'chesed',
    stat: 1,
    statLabel: 'Lovingkindness',
    availableAllies: [],
    availableCardBurns: 3,
    availableSparkBurns: 0,
  };

  function makeChesedChallengeState(): GameState {
    const base = makeFullGame({ playerCount: 2, seed: 1 });
    const activeIdx = base.players.findIndex((p) => p.id === base.activePlayerId);
    const players = base.players.map((p, idx) =>
      idx === activeIdx
        ? { ...p, position: 'chesed' as const, hand: [1, 2, 3] as readonly number[] }
        : { ...p, position: 'chesed' as const },
    );
    return {
      ...base,
      players,
      phase: 'challenge',
      challengeSubPhase: 'prep',
      pendingModifiers: EMPTY_PENDING_MODIFIERS,
      lastOutcome: undefined,
      encounter: { sefirah: 'chesed', seed: 1, retryCount: 0 },
    };
  }

  it('hides retry button in hoarding-fail react phase', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = renderEncounter({
        mode: 'hot-seat',
        initialState: makeChesedChallengeState(),
        context: hoardingContext,
        seed: 7, // seededRng(7).d20()=1 → 1+stat(1)=2 < DC(13) → guaranteed fail
      });
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      expect(document.querySelector('[data-fail-choice="retry"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows +2 Separation note in hoarding-fail accept button', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = renderEncounter({
        mode: 'hot-seat',
        initialState: makeChesedChallengeState(),
        context: hoardingContext,
        seed: 7, // seededRng(7).d20()=1 → 1+stat(1)=2 < DC(13) → guaranteed fail
      });
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      const acceptBtn = document.querySelector('[data-fail-choice="accept"]');
      expect(acceptBtn).not.toBeNull();
      expect(acceptBtn?.textContent).toMatch(/\+2/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows a pass, not a setback, when a staged gift makes Chesed unfold (#347)', () => {
    // The engine forces pass on an unfolding roll whatever the total.
    // The screen used to show its own numeric fail and offer "Accept
    // setback", which the engine now rejects after a pass.
    vi.useFakeTimers();
    try {
      const base = makeChesedChallengeState();
      const ally = base.players.find((p) => p.id !== base.activePlayerId);
      const { rerender } = renderEncounter({
        mode: 'hot-seat',
        initialState: {
          ...base,
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            giftCards: [{ arcanum: 1, recipientId: ally?.id ?? '' }],
          },
        },
        context: hoardingContext,
        seed: 7, // d20 = 1 → numeric fail
      });
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      expect(document.querySelector('[data-fail-choice="accept"]')).toBeNull();
      expect(document.querySelector('[data-fail-choice="retry"]')).toBeNull();
      expect(screen.getByRole('button', { name: /continue/i })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  /** Roll at Chesed with one gift staged, and wait out the resolve beat. */
  function rollWithOneGift(context: ChallengeContext): void {
    const base = makeChesedChallengeState();
    const ally = base.players.find((p) => p.id !== base.activePlayerId);
    const { rerender } = renderEncounter({
      mode: 'hot-seat',
      initialState: {
        ...base,
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          giftCards: [{ arcanum: 1, recipientId: ally?.id ?? '' }],
        },
      },
      context,
      seed: 7,
    });
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
    });
    act(() => {
      vi.advanceTimersByTime(800);
    });
    rerender();
  }

  it('keeps the Soul Door banner in step with the header once gifts lower the DC (#352)', () => {
    // Playtest 2027-01-02: after the roll the header said "DC 8" and
    // the banner still said "DC 13 → 11".
    vi.useFakeTimers();
    try {
      rollWithOneGift({ ...hoardingContext, soulDoorDelta: -2 });
      expect(document.querySelector('[data-soul-door]')?.textContent).toBe(
        'Soul Door open here: DC 13 − 2 (Soul Door) − 2 (gift) = 9',
      );
      const subtitle = document.querySelector('h2')?.nextElementSibling;
      expect(subtitle?.textContent).toMatch(/· DC 9$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says why the header DC dropped when gifts are the only adjustment (#352)', () => {
    vi.useFakeTimers();
    try {
      rollWithOneGift(hoardingContext);
      const subtitle = document.querySelector('h2')?.nextElementSibling;
      expect(subtitle?.textContent).toMatch(/· DC 11 \(gift −2\)$/);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EncounterScreen — burn picker consumes exactly the chosen cards (#344)', () => {
  /**
   * Regression for #344. The earlier picker tests pass a `turn` object
   * captured at render time, so the roll closed over a stale snapshot
   * and the double-consumption was invisible. This harness owns the
   * hook so the screen re-renders with the live `turn`, exactly as
   * PlayScreen does.
   */
  function makeTwoCardState(): GameState {
    const base = makeFullGame({ playerCount: 2, seed: 1 });
    const activeIdx = base.players.findIndex((p) => p.id === base.activePlayerId);
    const players = base.players.map((p, idx) =>
      idx === activeIdx
        ? {
            ...p,
            position: 'gevurah' as const,
            hand: [9, 4] as readonly number[], // The Hermit, The Emperor
            sparksHeld: new Set() as ReadonlySet<never>,
            stats: { ...p.stats, strength: 6 },
          }
        : p,
    );
    return {
      ...base,
      players,
      discardPile: [],
      phase: 'challenge',
      challengeSubPhase: 'prep',
      pendingModifiers: EMPTY_PENDING_MODIFIERS,
      lastOutcome: undefined,
      encounter: { sefirah: 'gevurah', seed: 42, retryCount: 0 },
    };
  }

  const context: ChallengeContext = {
    sefirah: 'gevurah',
    stat: 6,
    statLabel: 'strength',
    availableCardBurns: 2,
    availableSparkBurns: 0,
  };

  function LiveHarness({
    initialState,
    latest,
    mode = 'hot-seat',
  }: {
    readonly initialState: GameState;
    readonly latest: { state: GameState };
    readonly mode?: 'hot-seat' | 'multiplayer';
  }): JSX.Element {
    const rng = seededRng(1);
    const turn = useTurn({ initialState, rng });
    latest.state = turn.state;
    const player = turn.state.players.find((p) => p.id === turn.state.activePlayerId);
    if (!player) throw new Error('active player missing');
    return (
      <EncounterScreen
        context={context}
        rng={rng}
        mode={mode}
        turn={turn}
        onResolved={vi.fn()}
        player={player}
      />
    );
  }

  function clickBurnStepper(times: number): void {
    for (let i = 0; i < times; i++) {
      act(() => {
        fireEvent.click(
          document.querySelector(
            '[data-stepper="cardBurns"] button:last-of-type',
          ) as HTMLButtonElement,
        );
      });
    }
  }

  function pickAndRelease(arcanum: number): void {
    const pickerEl = document.querySelector('[data-burn-discard-picker]');
    if (!pickerEl) throw new Error('picker not found');
    act(() => {
      fireEvent.click(pickerEl.querySelector(`[data-arcanum="${arcanum}"]`) as HTMLButtonElement);
    });
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Release this card/ }));
    });
  }

  it('one staged burn with a 2-card hand costs only the chosen card and grants +3', () => {
    vi.useFakeTimers();
    try {
      const latest = { state: makeTwoCardState() };
      render(<LiveHarness initialState={latest.state} latest={latest} />);
      clickBurnStepper(1);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      pickAndRelease(9);

      const active = latest.state.players.find((p) => p.id === latest.state.activePlayerId);
      expect(active?.hand).toEqual([4]);
      expect(latest.state.discardPile).toEqual([9]);
      expect(latest.state.lastOutcome?.modifierBreakdown.cardBurn).toBe(3);
      expect(document.querySelector('[data-burn-discard-picker]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('locks the burn steppers while the picker is open', () => {
    vi.useFakeTimers();
    try {
      const latest = { state: makeTwoCardState() };
      render(<LiveHarness initialState={latest.state} latest={latest} />);
      clickBurnStepper(1);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      expect(document.querySelector('[data-burn-discard-picker]')).not.toBeNull();
      const stepperButtons = document.querySelectorAll('[data-stepper="cardBurns"] button');
      expect(stepperButtons).toHaveLength(2);
      for (const btn of stepperButtons) expect(btn).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('multiplayer: the pick replaces the stepper-staged head card, consuming only the pick', () => {
    vi.useFakeTimers();
    try {
      const latest = { state: makeTwoCardState() };
      render(<LiveHarness initialState={latest.state} latest={latest} mode="multiplayer" />);
      clickBurnStepper(1);
      // The stepper staged the head of the hand (9) on the engine.
      expect(latest.state.pendingModifiers.cardBurns).toEqual([9]);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      pickAndRelease(4);

      const active = latest.state.players.find((p) => p.id === latest.state.activePlayerId);
      expect(active?.hand).toEqual([9]);
      expect(latest.state.discardPile).toEqual([4]);
      expect(latest.state.lastOutcome?.modifierBreakdown.cardBurn).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('two staged burns ask for two picks and consume exactly those two cards', () => {
    vi.useFakeTimers();
    try {
      const latest = { state: makeTwoCardState() };
      render(<LiveHarness initialState={latest.state} latest={latest} />);
      clickBurnStepper(2);
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      expect(screen.getByText(/Choose a card to release \(1 of 2\)/)).toBeInTheDocument();
      pickAndRelease(4);
      // Picker stays open for the second pick and no longer offers the first card.
      const pickerEl = document.querySelector('[data-burn-discard-picker]');
      expect(pickerEl).not.toBeNull();
      expect(screen.getByText(/Choose a card to release \(2 of 2\)/)).toBeInTheDocument();
      expect(pickerEl?.querySelector('[data-arcanum="4"]')).toBeNull();
      pickAndRelease(9);

      const active = latest.state.players.find((p) => p.id === latest.state.activePlayerId);
      expect(active?.hand).toEqual([]);
      expect(latest.state.discardPile).toEqual([4, 9]);
      expect(latest.state.lastOutcome?.modifierBreakdown.cardBurn).toBe(6);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EncounterScreen — retry must stage a new burn (#345)', () => {
  // Hod (DC 12) has no per-Sefirah mandatory-burn gate, so the only
  // thing standing between the player and Roll after a retry is #345.
  const hodContext: ChallengeContext = {
    sefirah: 'hod',
    stat: 1,
    statLabel: 'Intellect',
    availableAllies: [],
    availableCardBurns: 2,
    availableSparkBurns: 0,
  };

  function makeHodChallengeState(hand: readonly number[]): GameState {
    const base = makeFullGame({ playerCount: 2, seed: 1 });
    const activeIdx = base.players.findIndex((p) => p.id === base.activePlayerId);
    const players = base.players.map((p, idx) =>
      idx === activeIdx
        ? { ...p, position: 'hod' as const, hand, sparksHeld: new Set() as ReadonlySet<never> }
        : { ...p, position: 'hod' as const },
    );
    return {
      ...base,
      players,
      phase: 'challenge',
      challengeSubPhase: 'prep',
      pendingModifiers: EMPTY_PENDING_MODIFIERS,
      lastOutcome: undefined,
      encounter: { sefirah: 'hod', seed: 1, retryCount: 0 },
    };
  }

  function rollToFail(rerender: () => void): void {
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
    });
    act(() => {
      vi.advanceTimersByTime(800);
    });
    rerender();
    expect(document.querySelector('[data-result="fail"]')).not.toBeNull();
  }

  it('labels the first retry "Burn a card to retry" when nothing has been burned', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = renderEncounter({
        mode: 'hot-seat',
        initialState: makeHodChallengeState([9, 4]),
        context: hodContext,
        seed: 7, // seededRng(7).d20()=1 → guaranteed fail
      });
      rollToFail(rerender);
      const retryBtn = document.querySelector('[data-fail-choice="retry"]');
      expect(retryBtn?.textContent).toBe('Burn a card to retry');
    } finally {
      vi.useRealTimers();
    }
  });

  it('labels the retry "Burn another card to retry" once a burn has been paid', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = renderEncounter({
        mode: 'hot-seat',
        initialState: makeHodChallengeState([9, 4]),
        context: hodContext,
        seed: 7,
      });
      act(() => {
        fireEvent.click(
          document.querySelector(
            '[data-stepper="cardBurns"] button:last-of-type',
          ) as HTMLButtonElement,
        );
      });
      rerender();
      // Two cards, one burn → the release picker asks which card pays.
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      rerender();
      act(() => {
        fireEvent.click(
          document.querySelector(
            '[data-burn-discard-picker] [data-arcanum="9"]',
          ) as HTMLButtonElement,
        );
      });
      rerender();
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /Release this card/ }));
      });
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      expect(document.querySelector('[data-result="fail"]')).not.toBeNull();
      const retryBtn = document.querySelector('[data-fail-choice="retry"]');
      expect(retryBtn?.textContent).toBe('Burn another card to retry');
    } finally {
      vi.useRealTimers();
    }
  });

  it('disables Roll after a retry until a new burn is staged', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = renderEncounter({
        mode: 'hot-seat',
        initialState: makeHodChallengeState([9, 4]),
        context: hodContext,
        seed: 7,
      });
      rollToFail(rerender);
      act(() => {
        fireEvent.click(document.querySelector('[data-fail-choice="retry"]') as HTMLButtonElement);
      });
      rerender();

      const roll = screen.getByRole('button', { name: /^Roll$/ });
      expect(roll).toBeDisabled();
      expect(document.querySelector('[data-retry-requires-burn]')).not.toBeNull();

      // Stage one card burn → the gate lifts.
      act(() => {
        fireEvent.click(
          document.querySelector(
            '[data-stepper="cardBurns"] button:last-of-type',
          ) as HTMLButtonElement,
        );
      });
      rerender();
      expect(screen.getByRole('button', { name: /^Roll$/ })).not.toBeDisabled();
      expect(document.querySelector('[data-retry-requires-burn]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides Retry when the player has nothing left to burn', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = renderEncounter({
        mode: 'hot-seat',
        initialState: makeHodChallengeState([]),
        context: { ...hodContext, availableCardBurns: 0, availableSparkBurns: 0 },
        seed: 7,
      });
      rollToFail(rerender);
      expect(document.querySelector('[data-fail-choice="retry"]')).toBeNull();
      expect(document.querySelector('[data-fail-choice="accept"]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('EncounterScreen — dialog fits the viewport (#353)', () => {
  function makeState(): GameState {
    const base = makeFullGame({ playerCount: 2, seed: 1 });
    const activeIdx = base.players.findIndex((p) => p.id === base.activePlayerId);
    const players = base.players.map((p, idx) =>
      idx === activeIdx
        ? {
            ...p,
            position: 'gevurah' as const,
            hand: [0, 1] as readonly number[],
            stats: { ...p.stats, strength: 6 },
          }
        : p,
    );
    return {
      ...base,
      players,
      phase: 'challenge',
      challengeSubPhase: 'prep',
      pendingModifiers: EMPTY_PENDING_MODIFIERS,
      lastOutcome: undefined,
      encounter: { sefirah: 'gevurah', seed: 42, retryCount: 0 },
    };
  }

  const context: ChallengeContext = {
    sefirah: 'gevurah',
    stat: 6,
    statLabel: 'strength',
    availableCardBurns: 2,
    availableSparkBurns: 0,
  };

  function mount(): { rerender: () => void } {
    const state = makeState();
    const rng = seededRng(1);
    const { result, rerender: rerenderHook } = renderHook(() =>
      useTurn({ initialState: state, rng }),
    );
    const player = state.players.find((p) => p.id === state.activePlayerId);
    if (!player) throw new Error('test setup: active player missing');
    const Wrapper = (): JSX.Element => (
      <EncounterScreen
        context={context}
        rng={rng}
        mode="hot-seat"
        turn={result.current}
        onResolved={vi.fn()}
        player={player}
      />
    );
    const view = render(<Wrapper />);
    return {
      rerender: () => {
        rerenderHook();
        view.rerender(<Wrapper />);
      },
    };
  }

  it('keeps the title and the Roll / Cancel row outside the scrolling body', () => {
    mount();
    const body = document.querySelector('[data-encounter-body]');
    expect(body).not.toBeNull();
    expect(body).toHaveClass('overflow-y-auto', 'min-h-0');
    const title = screen.getByRole('heading', { name: /Challenge:/ });
    expect(body?.contains(title)).toBe(false);
    // The burn steppers scroll; the primary action never does.
    expect(body?.querySelector('[data-stepper="cardBurns"]')).not.toBeNull();
    const roll = screen.getByRole('button', { name: /^Roll$/ });
    expect(body?.contains(roll)).toBe(false);
    const actions = document.querySelector('[data-encounter-actions]');
    expect(actions).toHaveClass('shrink-0');
    expect(actions?.contains(roll)).toBe(true);
  });

  it('keeps the react actions outside the scrolling body, and starts the phase at the top', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = mount();
      const body = document.querySelector('[data-encounter-body]') as HTMLElement;
      // Gevurah demands a burn: stage one, roll, release a card.
      const click = (target: Element | null): void => {
        act(() => {
          fireEvent.click(target as HTMLElement);
        });
        rerender();
      };
      click(document.querySelector('[data-stepper="cardBurns"] button:last-of-type'));
      click(screen.getByRole('button', { name: /^Roll$/ }));
      click(document.querySelector('[data-burn-discard-picker] [data-arcanum="0"]'));
      body.scrollTop = 120;
      click(screen.getByRole('button', { name: 'Release this card' }));
      act(() => {
        vi.advanceTimersByTime(800);
      });
      rerender();
      const action = document.querySelector(
        '[data-action="continue"], [data-fail-choice="accept"]',
      );
      expect(action).not.toBeNull();
      expect(body.contains(action)).toBe(false);
      expect(document.querySelector('[data-encounter-actions]')?.contains(action)).toBe(true);
      expect(body.scrollTop).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('scrolls the release picker into view when it opens and when a card is selected', () => {
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    vi.useFakeTimers();
    try {
      const { rerender } = mount();
      expect(scrollIntoView).not.toHaveBeenCalled();
      act(() => {
        fireEvent.click(
          document.querySelector(
            '[data-stepper="cardBurns"] button:last-of-type',
          ) as HTMLButtonElement,
        );
      });
      rerender();
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /^Roll$/ }));
      });
      rerender();

      const picker = document.querySelector('[data-burn-discard-picker]');
      expect(picker).not.toBeNull();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView.mock.instances[0]).toBe(picker);

      act(() => {
        fireEvent.click(picker?.querySelector('[data-arcanum="0"]') as HTMLElement);
      });
      rerender();
      expect(screen.getByRole('button', { name: 'Release this card' })).toBeInTheDocument();
      expect(scrollIntoView).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
      Element.prototype.scrollIntoView = original;
    }
  });
});
