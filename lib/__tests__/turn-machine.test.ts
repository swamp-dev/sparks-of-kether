import { describe, expect, it } from 'vitest';
import { checkEndgame } from '@/engine/endgame';
import { seededRng } from '@/engine/rng';
import {
  EMPTY_PENDING_MODIFIERS,
  EMPTY_SHELL_STATE,
  type CheckOutcome,
  type GameState,
  type TurnPhase,
} from '@/engine/types';
import { HAND_CAP, partitionPendingBurns, turnReducer, type TurnSnapshot } from '../turn-machine';
import { makeFullGame, makePlayer, makeState } from '@/test/fixtures';

/**
 * Pure-reducer tests. Cover the full event × phase matrix so the
 * hook tests can stay focused on React glue. Properties from #93
 * could plug into this surface without `renderHook`.
 *
 * Post-#227 review fix: `phase`, `challengeSubPhase`, and `lastOutcome`
 * live on `GameState` directly (not on `TurnSnapshot`). Tests build
 * a `TurnSnapshot` by spreading the desired phase machinery onto the
 * underlying state.
 */

function snapshotAt(phase: TurnPhase): TurnSnapshot {
  const state = makeFullGame({ playerCount: 2, seed: 1 });
  if (phase === 'challenge') {
    return {
      state: { ...state, phase, challengeSubPhase: 'prep' },
    };
  }
  return { state: { ...state, phase } };
}

const RNG = seededRng(1);

describe('turnReducer — phase guards', () => {
  it('rejects move when phase is not move', () => {
    const result = turnReducer(snapshotAt('challenge'), { kind: 'move', pathNumber: 32 }, RNG);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('wrong-phase');
    if (result.reason.kind !== 'wrong-phase') return;
    expect(result.reason.expected).toBe('move');
    expect(result.reason.actual).toBe('challenge');
  });

  it('rejects meditate when phase is challenge (not move or end)', () => {
    const result = turnReducer(snapshotAt('challenge'), { kind: 'meditate' }, RNG);
    expect(result.ok).toBe(false);
  });

  it('rejects prep-confirm when phase is not challenge', () => {
    const result = turnReducer(
      snapshotAt('move'),
      { kind: 'prep-confirm', sefirah: 'gevurah' },
      RNG,
    );
    expect(result.ok).toBe(false);
  });

  it('rejects accept-setback when phase is not challenge', () => {
    const result = turnReducer(
      snapshotAt('end'),
      { kind: 'accept-setback', sefirah: 'gevurah' },
      RNG,
    );
    expect(result.ok).toBe(false);
  });

  it('allows end-turn from a fresh move phase: a turn may be passed (#357)', () => {
    // #357: a player with no playable card ends the turn without
    // Meditating first. The seat rotates as on any other end-turn.
    const fresh = snapshotAt('move');
    const result = turnReducer(fresh, { kind: 'end-turn' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.activePlayerId).not.toBe(fresh.state.activePlayerId);
    expect(result.value.next.state.phase).toBe('move');
  });

  it.each(['challenge', 'kether'] as const)('still rejects end-turn from phase %s', (phase) => {
    const result = turnReducer(snapshotAt(phase), { kind: 'end-turn' }, RNG);
    expect(result.ok).toBe(false);
  });
});

describe('turnReducer — phase transitions', () => {
  it('meditate from move stays in move (hand grows by up to MEDITATE_DRAW)', () => {
    // #128 fix: meditate is a complete turn-action that draws 2 cards
    // (capped at HAND_CAP). The pre-#128 contract — `phase: 'draw'`,
    // state unchanged — was broken: the 'draw' handler only refilled
    // toward STARTING_HAND_SIZE so a meditating player at STARTING_HAND_SIZE
    // cards saw nothing happen.
    //
    // #503: post-#503 Meditate stays in `'move'` (pre-#503 it
    // transitioned to `'end'`) so the player may still play a card
    // the same turn. The `meditatedThisTurn` flag enforces the
    // once-per-turn cap.
    const before = snapshotAt('move');
    const result = turnReducer(before, { kind: 'meditate' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.meditatedThisTurn).toBe(true);
    // State changed (cards drew); not identity-preserved anymore.
    expect(result.value.next.state).not.toBe(before.state);
  });

  it('second meditate the same turn is rejected with already-meditated', () => {
    // #503: once-per-turn cap. The flag is reset in `endTurn` on seat
    // rotation; a second `meditate` event before that lands as a
    // distinct rejection kind so the UI / wire layer can render a
    // precise message.
    const before = snapshotAt('move');
    const first = turnReducer(before, { kind: 'meditate' }, RNG);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = turnReducer(first.value.next, { kind: 'meditate' }, RNG);
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.reason.kind).toBe('already-meditated');
  });

  it('post-meditate the player can still play a card to move (#503)', () => {
    // #503 acceptance: after Meditate, the freshly drawn cards are
    // usable in the same turn — the player should be able to play
    // one (or any other path-key in their hand) and arrive at the
    // next Sefirah without rolling the seat.
    const player = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [21], // The World, Malkuth↔Yesod
      clearedSefirot: new Set(['yesod']), // skip challenge for clarity
    });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        deck: [10, 11, 12],
        discardPile: [],
      },
    );
    const meditated = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'meditate' },
      RNG,
    );
    expect(meditated.ok).toBe(true);
    if (!meditated.ok) return;
    expect(meditated.value.next.state.phase).toBe('move');
    // Now play card 21 → move from malkuth → yesod.
    const moved = turnReducer(meditated.value.next, { kind: 'move', pathNumber: 32 }, RNG);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    // Sefirah arrival: player is now at yesod, phase stays 'move' (#298:
    // multi-path turns keep the phase in 'move' after no-challenge moves).
    expect(moved.value.next.state.players[0]?.position).toBe('yesod');
    expect(moved.value.next.state.phase).toBe('move');
  });

  it('end-turn from move is allowed when meditatedThisTurn is true (#503)', () => {
    // #503: Meditate is itself a complete turn-action; if the player
    // chooses not to play one of the freshly drawn cards, they must
    // still be able to end the turn. The reducer permits end-turn from
    // `'move'` when `meditatedThisTurn === true`.
    const before = snapshotAt('move');
    const meditated = turnReducer(before, { kind: 'meditate' }, RNG);
    expect(meditated.ok).toBe(true);
    if (!meditated.ok) return;
    const ended = turnReducer(meditated.value.next, { kind: 'end-turn' }, RNG);
    expect(ended.ok).toBe(true);
    if (!ended.ok) return;
    // Seat rotated; meditatedThisTurn cleared.
    expect(ended.value.next.state.phase).toBe('move');
    expect(ended.value.next.state.meditatedThisTurn).toBe(false);
  });

  it('move into uncleared check Sefirah → challenge phase + prep sub-phase', () => {
    // Player 0 at malkuth holds card 32 ("The World", Malkuth ↔ Yesod).
    // Yesod has a check; not yet cleared in a fresh game.
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [21] });
    const state = makeState({}, { players: [player] });
    const before: TurnSnapshot = { state: { ...state, phase: 'move' } };
    const result = turnReducer(before, { kind: 'move', pathNumber: 32 }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('challenge');
    expect(result.value.next.state.challengeSubPhase).toBe('prep');
    expect(result.value.next.state.players[0]?.position).toBe('yesod');
  });

  it('move into already-cleared Sefirah → stays in move phase, no sub-phase (#298)', () => {
    // #298: no-challenge arrivals stay in 'move' so the player may move
    // again. movedThisTurn is set. lastAction stays undefined (the
    // auto-advance timer no longer fires after a move — the player
    // clicks End Turn explicitly).
    const player = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [21],
      clearedSefirot: new Set(['yesod']),
    });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'move', pathNumber: 32 },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.challengeSubPhase).toBeUndefined();
    expect(result.value.next.state.movedThisTurn).toBe(true);
  });

  it('accept-setback from challenge react sub-phase → move + +1 separation + cleared sub-phase (#298)', () => {
    // #298: accept-setback now returns to 'move' so the player may move
    // again after absorbing the setback. Previously landed in 'end'.
    const player = makePlayer({ id: 'p1', position: 'gevurah', hand: [] });
    // Pre-banish 1 shell: a real game at sep=3 would have already
    // activated the first shell, so the maybeActivateShell hook is a no-op.
    const state = makeState(
      {},
      { players: [player], separation: 3, shells: { ...EMPTY_SHELL_STATE, malkuth: 'banished' } },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'react' } },
      { kind: 'accept-setback', sefirah: 'gevurah' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.challengeSubPhase).toBeUndefined();
    expect(result.value.next.state.separation).toBe(4);
    expect(result.value.next.state.lastAction).toBeUndefined();
  });

  it('end-turn from end → move phase + active player rotates', () => {
    const initial = makeFullGame({ playerCount: 2, seed: 7 });
    const result = turnReducer({ state: { ...initial, phase: 'end' } }, { kind: 'end-turn' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.activePlayerId).not.toBe(initial.activePlayerId);
  });

  it('move that is the last arrival at Kether trips the Final Threshold ritual (#345)', () => {
    // p1 already at Kether (held); p2 active, at Tiferet, holds arcanum 2.
    // p2 plays path 13 — convergence is met and the reducer skips the
    // regular phase-decision (no challenge, no draw), surfacing the
    // ritual state directly.
    const p1 = makePlayer({
      id: 'p1',
      position: 'kether',
      hand: [],
      arrivedAtKetherAt: 100,
    });
    const p2 = makePlayer({
      id: 'p2',
      position: 'tiferet',
      hand: [2],
    });
    const state = makeState({}, { players: [p1, p2], phase: 'move', activePlayerId: 'p2' });
    const result = turnReducer({ state }, { kind: 'move', pathNumber: 13 }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('kether');
    expect(result.value.next.state.ketherRitual).toBeDefined();
    expect(result.value.next.state.ketherRitual?.subPhase).toBe('trial');
    expect(result.value.next.state.ketherRitual?.trialOrder[0]).toBe('p2');
  });
});

describe('turnReducer — prep sub-phase: prep-add-modifier', () => {
  it('appends a card-burn modifier to PendingModifiers without consuming the card', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [3, 7, 12],
    });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 7 } },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.pendingModifiers.cardBurns).toEqual([7]);
    // Hand untouched.
    expect(result.value.next.state.players[0]?.hand).toEqual([3, 7, 12]);
    expect(result.value.next.state.phase).toBe('challenge');
    expect(result.value.next.state.challengeSubPhase).toBe('prep');
  });

  it('appends a spark-burn with sourcePlayerId without consuming the spark', () => {
    const ally = makePlayer({
      id: 'p2',
      name: 'Bea',
      position: 'gevurah',
      sparksHeld: new Set(['hod']),
    });
    const player = makePlayer({ id: 'p1', position: 'gevurah', hand: [] });
    const state = makeState({}, { players: [player, ally], activePlayerId: 'p1' });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'spark-burn', sefirah: 'hod', sourcePlayerId: 'p2' },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.pendingModifiers.sparkBurns).toEqual([
      { sefirah: 'hod', sourcePlayerId: 'p2' },
    ]);
    // Ally's spark untouched.
    expect(result.value.next.state.players[1]?.sparksHeld.has('hod')).toBe(true);
  });

  it('appends an assist-request without affecting ally state', () => {
    const ally = makePlayer({ id: 'p2', position: 'gevurah' });
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player, ally], activePlayerId: 'p1' });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'assist-request', allyId: 'p2' },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.pendingModifiers.assistRequests).toEqual(['p2']);
  });

  it('rejects prep-add-modifier outside the prep sub-phase', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'react' } },
      { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 7 } },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('wrong-sub-phase');
  });

  it('rejects card-burn for an arcanum that is not in hand (#281 trust boundary)', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [3, 7, 12],
    });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'card-burn', arcanum: 99 },
      },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('card-not-in-hand');
  });

  it('rejects a second card-burn for the same arcanum when only one copy is in hand', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [3, 7, 12],
    });
    const state = makeState(
      {},
      {
        players: [player],
        // First copy already staged.
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [7] },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'card-burn', arcanum: 7 },
      },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('card-not-in-hand');
  });

  it('allows a second card-burn for an arcanum that is held twice in hand', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [7, 7, 12],
    });
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [7] },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'card-burn', arcanum: 7 },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.pendingModifiers.cardBurns).toEqual([7, 7]);
  });

  it('rejects spark-burn for a (sefirah, source) the source player does not hold (#281 trust boundary)', () => {
    const ally = makePlayer({
      id: 'p2',
      position: 'gevurah',
      sparksHeld: new Set(['hod']),
    });
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player, ally], activePlayerId: 'p1' });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        // Ally holds 'hod', not 'binah'.
        modifier: { kind: 'spark-burn', sefirah: 'binah', sourcePlayerId: 'p2' },
      },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('spark-not-held');
  });

  it('rejects a second spark-burn for the same (sefirah, source) slot', () => {
    const ally = makePlayer({
      id: 'p2',
      position: 'gevurah',
      sparksHeld: new Set(['hod']),
    });
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState(
      {},
      {
        players: [player, ally],
        activePlayerId: 'p1',
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          sparkBurns: [{ sefirah: 'hod', sourcePlayerId: 'p2' }],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'spark-burn', sefirah: 'hod', sourcePlayerId: 'p2' },
      },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('spark-not-held');
  });

  it('caps assistRequests at 2 — third add is rejected', () => {
    const allyA = makePlayer({ id: 'p2', position: 'gevurah' });
    const allyB = makePlayer({ id: 'p3', position: 'gevurah' });
    const allyC = makePlayer({ id: 'p4', position: 'gevurah' });
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player, allyA, allyB, allyC], activePlayerId: 'p1' });
    let snap: TurnSnapshot = {
      state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' },
    };
    const r1 = turnReducer(
      snap,
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'assist-request', allyId: 'p2' },
      },
      RNG,
    );
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    snap = r1.value.next;
    const r2 = turnReducer(
      snap,
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'assist-request', allyId: 'p3' },
      },
      RNG,
    );
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    snap = r2.value.next;
    expect(snap.state.pendingModifiers.assistRequests).toEqual(['p2', 'p3']);
    const r3 = turnReducer(
      snap,
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'assist-request', allyId: 'p4' },
      },
      RNG,
    );
    // Third assist must be rejected; cap is 2.
    expect(r3.ok).toBe(false);
  });
});

describe('turnReducer — prep sub-phase: prep-remove-modifier', () => {
  it('removes the first matching card-burn entry by value', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [3, 7, 12],
    });
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [3, 7, 7] },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-remove-modifier',
        modifier: { kind: 'card-burn', arcanum: 7 },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // First matching 7 removed; the second 7 stays.
    expect(result.value.next.state.pendingModifiers.cardBurns).toEqual([3, 7]);
  });

  it('silently no-ops when the modifier is not present', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [3] },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-remove-modifier',
        modifier: { kind: 'card-burn', arcanum: 99 },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.pendingModifiers.cardBurns).toEqual([3]);
  });

  it('removes the first matching assist-request', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          assistRequests: ['p2', 'p3'],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-remove-modifier',
        modifier: { kind: 'assist-request', allyId: 'p2' },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.pendingModifiers.assistRequests).toEqual(['p3']);
  });

  it('rejects prep-remove-modifier outside the prep sub-phase', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'react' } },
      {
        kind: 'prep-remove-modifier',
        modifier: { kind: 'card-burn', arcanum: 7 },
      },
      RNG,
    );
    expect(result.ok).toBe(false);
  });
});

describe('turnReducer — prep sub-phase: prep-confirm', () => {
  it('transitions to react sub-phase on pass and clears pendingModifiers', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [],
      stats: {
        unity: 10,
        insight: 10,
        understanding: 10,
        lovingkindness: 10,
        strength: 12,
        harmony: 10,
        passion: 10,
        intellect: 10,
        intuition: 10,
        body: 10,
      },
    });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        outcome: {
          rolled: 18,
          statContribution: 12,
          modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
          total: 30,
          effectiveDC: 15,
          pass: true,
        },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('challenge');
    expect(result.value.next.state.challengeSubPhase).toBe('react');
    expect(result.value.meta?.challenge.outcome.pass).toBe(true);
    expect(result.value.next.state.players[0]?.clearedSefirot.has('gevurah')).toBe(true);
    expect(result.value.next.state.pendingModifiers.cardBurns).toEqual([]);
    expect(result.value.next.state.pendingModifiers.sparkBurns).toEqual([]);
    expect(result.value.next.state.pendingModifiers.assistRequests).toEqual([]);
  });

  it('transitions to react sub-phase on fail and exposes failed outcome via lastOutcome', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah', hand: [] });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        outcome: {
          rolled: 1,
          statContribution: 10,
          modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
          total: 11,
          effectiveDC: 15,
          pass: false,
        },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('challenge');
    expect(result.value.next.state.challengeSubPhase).toBe('react');
    expect(result.value.next.state.lastOutcome?.pass).toBe(false);
    expect(result.value.meta?.challenge.outcome.pass).toBe(false);
  });

  it('treats a staged card-burn no longer in hand as previously consumed (cumulative retry semantic, #281)', () => {
    // Pre-#281, an arcanum staged in pendingModifiers but absent from
    // hand was reported as `dropped` and stripped from the d20
    // modifier. With consumption (#281) the only legitimate way for
    // that to happen is a prior failed prep-confirm that already
    // consumed the card — so the engine credits it toward the
    // cumulative `cardBurns` count (design § 6 retry semantics) and
    // does NOT surface it as dropped.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [], // empty — staged card 7 was consumed by a prior failed roll
    });
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          cardBurns: [7],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        outcome: {
          rolled: 18,
          statContribution: 10,
          modifierBreakdown: { assist: 0, cardBurn: 3, sparkBurn: 0 },
          total: 31,
          effectiveDC: 15,
          pass: true,
        },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Card-burn drops are no longer surfaced (see translatePendingModifiers
    // JSDoc). meta.dropped only carries assist drops now.
    expect(result.value.meta?.dropped.filter((d) => d.kind === 'card-burn')).toEqual([]);
    // Hand stays empty (nothing to consume) and discard is untouched —
    // the engine knew the card was already gone.
    expect(result.value.next.state.players[0]?.hand).toEqual([]);
    expect(result.value.next.state.discardPile).toEqual([]);
  });

  it('drops invalid assist-request (ally not at same Sefirah) and surfaces it in meta.dropped', () => {
    const ally = makePlayer({
      id: 'p2',
      position: 'tiferet', // not at active player's gevurah
    });
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState(
      {},
      {
        players: [player, ally],
        activePlayerId: 'p1',
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          assistRequests: ['p2'],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        outcome: {
          rolled: 18,
          statContribution: 10,
          modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
          total: 28,
          effectiveDC: 15,
          pass: true,
        },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.meta?.dropped).toEqual([{ kind: 'assist-request', allyId: 'p2' }]);
  });

  it('rejects prep-confirm outside the prep sub-phase', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'react' } },
      { kind: 'prep-confirm', sefirah: 'gevurah' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('wrong-sub-phase');
  });

  it('honours directAssistStats override and ignores staged assistRequests', () => {
    // E4 hot-seat hatch (#229): the wrapper passes pre-built
    // `assistStats: number[]` (full ally stats — engine halves on
    // sum). The override must short-circuit translation so the
    // numbers the modal showed the player are exactly what the
    // engine sees. Staged `assist-request`s on the same snapshot
    // are NOT credited (the wrapper does not stage them; this is
    // belt-and-braces in case both ever coexist).
    const ally = makePlayer({
      id: 'p2',
      position: 'gevurah',
      stats: { ...DEFAULT_STATS_FOR_TEST, strength: 14 },
    });
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      stats: { ...DEFAULT_STATS_FOR_TEST, strength: 10 },
    });
    const state = makeState(
      {},
      {
        players: [player, ally],
        activePlayerId: 'p1',
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          // Staged assist that would normally contribute 14/2 = 7;
          // the override should make this irrelevant.
          assistRequests: ['p2'],
        },
        phase: 'challenge',
        challengeSubPhase: 'prep',
      },
    );
    const result = turnReducer(
      { state },
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        // Different magnitude (8) so the assertion can distinguish
        // override-was-honoured from staged-was-translated.
        directAssistStats: [8],
        outcome: {
          rolled: 18,
          statContribution: 10,
          modifierBreakdown: { assist: 4, cardBurn: 0, sparkBurn: 0 },
          total: 32,
          effectiveDC: 15,
          pass: true,
        },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // The challenge resolved successfully — staged assist-request
    // does NOT appear in `meta.dropped` because translation never
    // produced it. (The override path skips translation's drop
    // accounting for assists.) The state advanced (Sefirah cleared
    // → success path), confirming `resolveChallenge` saw the
    // override-supplied stats.
    expect(result.value.next.state.players[0]?.clearedSefirot.has('gevurah')).toBe(true);
  });

  it('derives shortcutPenalty from lastArrivalPathNumber and bumps effectiveDC by +3 on a central-pillar arrival', () => {
    // #286 Path B: the reducer derives `shortcutPenalty` at confirm
    // time from `state.players[active].lastArrivalPathNumber` rather
    // than honouring an event-side override. A player who arrived
    // via path 25 (Tiferet ↔ Yesod, all-balance pillars) is on a
    // central-pillar shortcut and faces the +3 DC penalty —
    // yesod base DC 12 → effective 15. We use an aries player at a
    // non-soul-door sefirah (yesod) so the soul-door delta stays 0
    // and the assertion isolates the shortcut bump.
    //
    // No `outcome` is passed: the engine calls `rollCheck` and the
    // resulting `effectiveDC` is computed from the derived
    // `modifiers.shortcutPenalty`, which is the assertion target.
    const player = makePlayer({
      id: 'p1',
      position: 'yesod',
      stats: { ...DEFAULT_STATS_FOR_TEST, intuition: 10 },
      lastArrivalPathNumber: 25,
    });
    const state = makeState(
      {},
      { players: [player], phase: 'challenge', challengeSubPhase: 'prep' },
    );
    const result = turnReducer(
      { state },
      {
        kind: 'prep-confirm',
        sefirah: 'yesod',
      },
      seededRng(1),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // yesod base DC 12; with +3 shortcut, effective 15.
    expect(result.value.meta?.challenge.outcome.effectiveDC).toBe(15);
  });

  it('derives shortcutPenalty=false on a non-shortcut arrival (path 14, mercy/severity)', () => {
    // Counter-test: a non-central-pillar arrival. Path 14
    // (Chokmah ↔ Binah, mercy/severity) is NOT a shortcut. Baseline
    // DC applies. Aries player at binah (not a soul door), so the
    // delta is purely the shortcut derivation.
    const player = makePlayer({
      id: 'p1',
      position: 'binah',
      stats: { ...DEFAULT_STATS_FOR_TEST, understanding: 10 },
      lastArrivalPathNumber: 14,
    });
    const state = makeState(
      {},
      { players: [player], phase: 'challenge', challengeSubPhase: 'prep' },
    );
    const result = turnReducer(
      { state },
      {
        kind: 'prep-confirm',
        sefirah: 'binah',
      },
      seededRng(1),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // binah base DC 16; no shortcut bump.
    expect(result.value.meta?.challenge.outcome.effectiveDC).toBe(16);
  });

  it('derives shortcutPenalty=false when lastArrivalPathNumber is unset (fresh game / pre-move)', () => {
    // Fixture default: no `lastArrivalPathNumber` set. Folds to
    // non-shortcut so the engine never throws on a pre-#275
    // snapshot or a synthesised test state without prior moves.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      stats: { ...DEFAULT_STATS_FOR_TEST, strength: 10 },
    });
    const state = makeState(
      {},
      { players: [player], phase: 'challenge', challengeSubPhase: 'prep' },
    );
    const result = turnReducer(
      { state },
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
      },
      seededRng(1),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.meta?.challenge.outcome.effectiveDC).toBe(15);
  });

  it('derived-shortcut failure → accept-setback still produces +2 Separation and position rollback (#275 / #303 regression)', () => {
    // End-to-end #275 regression coverage under the #286 derivation:
    // a path-25 arrival (Tiferet ↔ Yesod, central pillar) at yesod
    // produces +3 DC; a forced-fail outcome lands in `react`; an
    // `accept-setback` event with `shortcut: true` then ticks
    // Separation by 2 (not 1) AND rolls the player back to tiferet.
    // Pre-#286 the shortcut bit was an event-side override; under
    // derivation the same flow must reach the same final state.
    const player = makePlayer({
      id: 'p1',
      position: 'yesod',
      stats: { ...DEFAULT_STATS_FOR_TEST, intuition: 10 },
      lastArrivalPathNumber: 25,
    });
    const state = makeState(
      {},
      {
        players: [player],
        separation: 0,
        phase: 'challenge',
        challengeSubPhase: 'prep',
      },
    );
    // 1) Confirm with a forced-fail pre-rolled outcome that already
    //    bakes in the +3 effectiveDC from the derivation. (We pass a
    //    pre-rolled `outcome` because using the engine's seededRng
    //    path can pass on lucky rolls. The assertion is on the post-
    //    setback state, not on the d20 itself.)
    const confirm = turnReducer(
      { state },
      {
        kind: 'prep-confirm',
        sefirah: 'yesod',
        outcome: {
          rolled: 1,
          statContribution: 10,
          modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
          total: 11,
          effectiveDC: 15,
          pass: false,
        },
      },
      seededRng(1),
    );
    expect(confirm.ok).toBe(true);
    if (!confirm.ok) return;
    expect(confirm.value.next.state.lastOutcome?.pass).toBe(false);

    // 2) Accept setback on a shortcut: +2 Separation + rollback.
    const setback = turnReducer(
      confirm.value.next,
      { kind: 'accept-setback', sefirah: 'yesod', shortcut: true },
      seededRng(1),
    );
    expect(setback.ok).toBe(true);
    if (!setback.ok) return;
    expect(setback.value.next.state.separation).toBe(2);
    // #275: position rolls back to tiferet (other endpoint of path 25).
    expect(setback.value.next.state.players[0]?.position).toBe('tiferet');
    // Phase teardown: leaves challenge → move (#298: pre-#298 this was
    // 'end'), sub-phase cleared.
    expect(setback.value.next.state.phase).toBe('move');
    expect(setback.value.next.state.challengeSubPhase).toBeUndefined();
  });

  it('non-shortcut failure → accept-setback pushes back, and the same turn cannot re-enter the challenge (#347)', () => {
    // Path 30 (Hod ↔ Yesod) is not a shortcut. The player holds a
    // second copy of The Sun (arcanum 19), so only the retry-next-turn
    // rule stops an immediate second attempt: accept-setback lands in
    // 'move' (#298), which has no once-per-turn limit.
    const player = makePlayer({
      id: 'p1',
      position: 'yesod',
      hand: [19],
      lastArrivalPathNumber: 30,
    });
    const state = makeState(
      {},
      {
        players: [player, makePlayer({ id: 'p2', position: 'malkuth' })],
        activePlayerId: 'p1',
        separation: 0,
        phase: 'challenge',
        challengeSubPhase: 'react',
        lastOutcome: {
          rolled: 1,
          statContribution: 1,
          modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
          total: 2,
          effectiveDC: 12,
          pass: false,
        },
      },
    );
    const setback = turnReducer(
      { state },
      { kind: 'accept-setback', sefirah: 'yesod' },
      seededRng(1),
    );
    expect(setback.ok).toBe(true);
    if (!setback.ok) return;
    const after = setback.value.next.state;
    expect(after.separation).toBe(1);
    expect(after.players[0]?.position).toBe('hod');
    expect(after.phase).toBe('move');

    const retry = turnReducer(setback.value.next, { kind: 'move', pathNumber: 30 }, seededRng(1));
    expect(retry.ok).toBe(false);
    if (retry.ok) return;
    expect(retry.reason).toEqual({
      kind: 'move-rejected',
      cause: { kind: 'setback-retry-next-turn', sefirah: 'yesod' },
    });
  });

  it('the path card of a non-shortcut setback is back in hand after end-turn, and the retry is open on the next turn (#347)', () => {
    // No second copy: the only way back onto Yesod is the returned
    // card (The Sun, arcanum 19, path 30).
    const failed = {
      rolled: 1,
      statContribution: 1,
      modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
      total: 2,
      effectiveDC: 12,
      pass: false,
    };
    const state = makeState(
      {},
      {
        players: [
          makePlayer({ id: 'p1', position: 'yesod', hand: [], lastArrivalPathNumber: 30 }),
          makePlayer({ id: 'p2', position: 'malkuth', hand: [0, 1, 2, 3] }),
        ],
        activePlayerId: 'p1',
        discardPile: [19],
        movedThisTurn: true,
        phase: 'challenge',
        challengeSubPhase: 'react',
        lastOutcome: failed,
      },
    );
    const rng = seededRng(1);
    const setback = turnReducer({ state }, { kind: 'accept-setback', sefirah: 'yesod' }, rng);
    expect(setback.ok).toBe(true);
    if (!setback.ok) return;
    // Same turn: the card is back in hand but listed as returned, and
    // the path it opens leads to the Sefirah closed for this turn.
    expect(setback.value.next.state.players[0]?.hand).toEqual([19]);
    expect(setback.value.next.state.setbackCardsThisTurn).toEqual([19]);
    expect(setback.value.next.state.discardPile).toEqual([]);
    const sameTurn = turnReducer(setback.value.next, { kind: 'move', pathNumber: 30 }, rng);
    expect(sameTurn.ok).toBe(false);

    const p1Done = turnReducer(setback.value.next, { kind: 'end-turn' }, rng);
    expect(p1Done.ok).toBe(true);
    if (!p1Done.ok) return;
    expect(p1Done.value.next.state.players[0]?.hand).toContain(19);

    // p2 meditates (a full turn-action) and passes the turn back.
    const p2Meditated = turnReducer(p1Done.value.next, { kind: 'meditate' }, rng);
    expect(p2Meditated.ok).toBe(true);
    if (!p2Meditated.ok) return;
    const p2Done = turnReducer(p2Meditated.value.next, { kind: 'end-turn' }, rng);
    expect(p2Done.ok).toBe(true);
    if (!p2Done.ok) return;
    expect(p2Done.value.next.state.activePlayerId).toBe('p1');

    const retry = turnReducer(p2Done.value.next, { kind: 'move', pathNumber: 30 }, rng);
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    expect(retry.value.next.state.players[0]?.position).toBe('yesod');
    expect(retry.value.next.state.phase).toBe('challenge');
  });

  it('a card returned by a setback cannot be burned in another challenge the same turn (#347)', () => {
    // After the setback the player moved on to another uncleared
    // Sefirah. The returned Sun (19) is in hand but not playable yet;
    // the Chariot (7) is.
    const state = makeState(
      {},
      {
        players: [makePlayer({ id: 'p1', position: 'gevurah', hand: [19, 7] })],
        setbackCardsThisTurn: [19],
        phase: 'challenge',
        challengeSubPhase: 'prep',
      },
    );
    const locked = turnReducer(
      { state },
      { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 19 } },
      RNG,
    );
    expect(locked.ok).toBe(false);
    if (locked.ok) return;
    expect(locked.reason.kind).toBe('card-not-in-hand');

    const free = turnReducer(
      { state },
      { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 7 } },
      RNG,
    );
    expect(free.ok).toBe(true);
  });

  it.each(['gevurah', 'tiferet', 'binah'] as const)(
    'waives the %s burn gate when the only card in hand is one a setback returned (#347)',
    (sefirah) => {
      // The returned Sun (19) cannot be staged, so the gate must not
      // ask for it: the player could never confirm.
      const state = makeState(
        {},
        {
          players: [makePlayer({ id: 'p1', position: sefirah, hand: [19] })],
          setbackCardsThisTurn: [19],
          encounter: { sefirah, seed: 1, retryCount: 0 },
          phase: 'challenge',
          challengeSubPhase: 'prep',
        },
      );
      const confirm = turnReducer({ state }, { kind: 'prep-confirm', sefirah }, RNG);
      if (!confirm.ok) expect(confirm.reason.kind).not.toBe(`${sefirah}-requires-burn`);
      expect(confirm.ok).toBe(true);
    },
  );

  it('rejects react-retry when the only card in hand is one a setback returned (#347)', () => {
    // Nothing can be burned, so the retried prep could never confirm.
    const state = makeState(
      {},
      {
        players: [makePlayer({ id: 'p1', position: 'hod', hand: [19] })],
        setbackCardsThisTurn: [19],
        encounter: { sefirah: 'hod', seed: 1, retryCount: 0 },
        lastOutcome: {
          rolled: 1,
          statContribution: 1,
          modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
          total: 2,
          effectiveDC: 12,
          pass: false,
        },
        phase: 'challenge',
        challengeSubPhase: 'react',
      },
    );
    const retry = turnReducer({ state }, { kind: 'react-retry' }, RNG);
    expect(retry.ok).toBe(false);
    if (retry.ok) return;
    expect(retry.reason.kind).toBe('retry-nothing-to-burn');
  });

  it('refuses accept-setback after a passed challenge and leaves Separation unchanged', () => {
    // #347, #408: a setback adds Separation, moves the player and returns
    // a card; it needs a failure. A refusal carries no next state, so
    // "unchanged" means the reducer did not touch the state it was given.
    const state = makeState(
      {},
      {
        players: [makePlayer({ id: 'p1', position: 'yesod', lastArrivalPathNumber: 30 })],
        discardPile: [19],
        separation: 3,
        phase: 'challenge',
        challengeSubPhase: 'react',
        lastOutcome: {
          rolled: 20,
          statContribution: 1,
          modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
          total: 21,
          effectiveDC: 12,
          pass: true,
        },
      },
    );
    const before = structuredClone(state);
    const result = turnReducer({ state }, { kind: 'accept-setback', sefirah: 'yesod' }, RNG);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('accept-setback-on-pass');
    expect(state.separation).toBe(3);
    expect(state.players[0]?.position).toBe('yesod');
    expect(state.discardPile).toEqual([19]);
    expect(state).toEqual(before);
  });
});

describe('turnReducer — prep-confirm: burn consumption (#281)', () => {
  // The bug: pre-fix, prep-confirm read cardBurns as a count to compute
  // the d20 modifier but never moved the actual arcana from hand to
  // discardPile, letting players "spend" the same card across multiple
  // challenges with no real cost. design/mechanics.md § "Card burn":
  // "(The card goes to discard; you cannot use it to travel.)"
  // Sunk-cost — burns are paid whether the roll passes or fails.
  it('moves staged cardBurn arcana from player.hand to state.discardPile on pass', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [3, 7, 11],
      stats: { ...DEFAULT_STATS_FOR_TEST, strength: 12 },
    });
    const state = makeState(
      {},
      {
        players: [player],
        discardPile: [99],
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          cardBurns: [3, 7],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        outcome: {
          rolled: 18,
          statContribution: 12,
          modifierBreakdown: { assist: 0, cardBurn: 6, sparkBurn: 0 },
          total: 36,
          effectiveDC: 15,
          pass: true,
        },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.next.state.players[0];
    // Cards 3 and 7 consumed; 11 still in hand. Hand sorting preserved
    // for the survivor — the consumption is a removal-by-value, not a
    // re-deal.
    expect(after?.hand).toEqual([11]);
    // Discard grew by 2; pre-existing entry [99] preserved.
    expect(result.value.next.state.discardPile).toEqual([99, 3, 7]);
  });

  it('moves staged cardBurn arcana from hand to discardPile on FAIL (sunk cost)', () => {
    // design/mechanics.md § "Card burn": "(The card goes to discard;
    // you cannot use it to travel.)" The cards are paid at confirm,
    // not refunded on fail. This is the asymmetric design choice that
    // makes burns a real strategic tradeoff — the player pays whether
    // the d20 lands favorably or not.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [3, 7, 11],
    });
    const state = makeState(
      {},
      {
        players: [player],
        discardPile: [],
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          cardBurns: [3, 7],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        outcome: {
          rolled: 1,
          statContribution: 10,
          modifierBreakdown: { assist: 0, cardBurn: 6, sparkBurn: 0 },
          total: 17,
          effectiveDC: 25, // forced fail
          pass: false,
        },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.lastOutcome?.pass).toBe(false);
    // Hand and discard mutated as if the burn paid out, even though
    // the roll failed.
    expect(result.value.next.state.players[0]?.hand).toEqual([11]);
    expect(result.value.next.state.discardPile).toEqual([3, 7]);
    // pendingModifiers.cardBurns preserved so retry sees the cumulative
    // stack (design § 6) — assertion guards the engine isn't accidentally
    // double-clearing the staging on fail.
    expect(result.value.next.state.pendingModifiers.cardBurns).toEqual([3, 7]);
  });

  it('does NOT re-consume previously-consumed cards on react-retry → prep-confirm', () => {
    // Round-trip the full retry loop: stage [3, 7], confirm (fail), the
    // engine consumes both. react-retry brings the player back to prep
    // with pendingModifiers.cardBurns=[3, 7] preserved but hand=[11].
    // The player stages a fresh card 11 and confirms again. The engine
    // must consume only 11 (the new one); 3 and 7 are already gone.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [3, 7, 11],
    });
    let snap: TurnSnapshot = {
      state: {
        ...makeState({}, { players: [player] }),
        phase: 'challenge',
        challengeSubPhase: 'prep',
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          cardBurns: [3, 7],
        },
      },
    };

    // First confirm: forced fail.
    const FAIL: CheckOutcome = {
      rolled: 1,
      statContribution: 10,
      modifierBreakdown: { assist: 0, cardBurn: 6, sparkBurn: 0 },
      total: 17,
      effectiveDC: 25,
      pass: false,
    };
    const c1 = turnReducer(snap, { kind: 'prep-confirm', sefirah: 'gevurah', outcome: FAIL }, RNG);
    expect(c1.ok).toBe(true);
    if (!c1.ok) return;
    snap = c1.value.next;
    expect(snap.state.players[0]?.hand).toEqual([11]);
    expect(snap.state.discardPile).toEqual([3, 7]);

    // Retry → prep with cumulative [3, 7] still staged.
    const retry = turnReducer(snap, { kind: 'react-retry' }, RNG);
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    snap = retry.value.next;
    expect(snap.state.challengeSubPhase).toBe('prep');
    expect(snap.state.pendingModifiers.cardBurns).toEqual([3, 7]);

    // Stage a 3rd card on the smaller hand.
    const add = turnReducer(
      snap,
      { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 11 } },
      RNG,
    );
    expect(add.ok).toBe(true);
    if (!add.ok) return;
    snap = add.value.next;
    expect(snap.state.pendingModifiers.cardBurns).toEqual([3, 7, 11]);

    // Second confirm: forced pass. The d20 modifier credits all 3
    // burns (cumulative length × 3 = +9) — verified via the supplied
    // outcome — and only card 11 (the only one still in hand) is
    // consumed. Hand drops to [], discard becomes [3, 7, 11].
    const PASS: CheckOutcome = {
      rolled: 18,
      statContribution: 10,
      modifierBreakdown: { assist: 0, cardBurn: 9, sparkBurn: 0 },
      total: 37,
      effectiveDC: 15,
      pass: true,
    };
    const c2 = turnReducer(snap, { kind: 'prep-confirm', sefirah: 'gevurah', outcome: PASS }, RNG);
    expect(c2.ok).toBe(true);
    if (!c2.ok) return;
    snap = c2.value.next;
    expect(snap.state.players[0]?.hand).toEqual([]);
    expect(snap.state.discardPile).toEqual([3, 7, 11]);
    // Player cleared the Sefirah on the passing retry.
    expect(snap.state.players[0]?.clearedSefirot.has('gevurah')).toBe(true);
  });

  it('credits cumulative cardBurns length toward the rolled modifier (no engine outcome supplied)', () => {
    // Same retry scenario as above but lets the engine compute the
    // outcome (no `outcome` field on the event). Pinning that the d20
    // modifier sees cumulative count 3, not just the in-hand survivors
    // count 1 — design § 6 retry semantic.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      stats: { ...DEFAULT_STATS_FOR_TEST, strength: 10 },
      hand: [11], // 3 and 7 already consumed by a prior failed roll
    });
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          cardBurns: [3, 7, 11],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'gevurah' },
      seededRng(1),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Cumulative card-burn modifier: 3 burns × +3 = +9 in the breakdown.
    expect(result.value.meta?.challenge.outcome.modifierBreakdown.cardBurn).toBe(9);
    // Only the one in-hand card was consumed.
    expect(result.value.next.state.players[0]?.hand).toEqual([]);
    expect(result.value.next.state.discardPile).toEqual([11]);
  });

  it('moves staged sparkBurn from sparksHeld to spentSparks on confirm', () => {
    // Same shape as cards: the engine reads sparkBurns as a count for
    // the +5 modifier but pre-#281 never removed the spark from
    // sparksHeld. Pin that the source player's spark is consumed and
    // recorded in spentSparks (mirrors the endgame spark-spent flow).
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      sparksHeld: new Set(['hod', 'netzach']),
      stats: { ...DEFAULT_STATS_FOR_TEST, strength: 10 },
    });
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          sparkBurns: [{ sefirah: 'hod', sourcePlayerId: 'p1' }],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        outcome: {
          rolled: 18,
          statContribution: 10,
          modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 5 },
          total: 33,
          effectiveDC: 15,
          pass: true,
        },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.next.state.players[0];
    // Hod consumed; netzach untouched.
    expect(after?.sparksHeld.has('hod')).toBe(false);
    expect(after?.sparksHeld.has('netzach')).toBe(true);
    // The newly-earned gevurah spark from clearing the challenge IS in
    // sparksHeld (added by resolveChallenge on pass) — independent of
    // the consumption side.
    expect(after?.sparksHeld.has('gevurah')).toBe(true);
    // Spent ledger updated.
    expect(result.value.next.state.spentSparks).toContainEqual({
      playerId: 'p1',
      sefirah: 'hod',
    });
  });

  it('hot-seat wrapper consumes cards via the same prep-confirm path', () => {
    // The hot-seat `submitChallenge` wrapper synthesizes
    // prep-add-modifier events from the head of the player's hand,
    // then calls prep-confirm with the `directAssistStats` hatch
    // (#286 dropped the sibling `shortcutPenalty` override — the
    // reducer derives it from `lastArrivalPathNumber` now). Card
    // consumption flows through the same reducer case as the
    // multiplayer per-step path, so the fix covers both. This test
    // pins that integration.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [3, 7, 11],
    });
    let snap: TurnSnapshot = {
      state: {
        ...makeState({}, { players: [player] }),
        phase: 'challenge',
        challengeSubPhase: 'prep',
      },
    };
    // Stage two card-burns the same way the wrapper would.
    const stage1 = turnReducer(
      snap,
      { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 3 } },
      RNG,
    );
    expect(stage1.ok).toBe(true);
    if (!stage1.ok) return;
    snap = stage1.value.next;
    const stage2 = turnReducer(
      snap,
      { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 7 } },
      RNG,
    );
    expect(stage2.ok).toBe(true);
    if (!stage2.ok) return;
    snap = stage2.value.next;

    // Confirm with the wrapper's surviving hatch field
    // (directAssistStats=[]). Consumption still applies.
    const confirm = turnReducer(
      snap,
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        directAssistStats: [],
        outcome: {
          rolled: 18,
          statContribution: 10,
          modifierBreakdown: { assist: 0, cardBurn: 6, sparkBurn: 0 },
          total: 34,
          effectiveDC: 15,
          pass: true,
        },
      },
      RNG,
    );
    expect(confirm.ok).toBe(true);
    if (!confirm.ok) return;
    expect(confirm.value.next.state.players[0]?.hand).toEqual([11]);
    expect(confirm.value.next.state.discardPile).toEqual([3, 7]);
  });
});

// Locally re-declare DEFAULT_STATS keys for the override test so we
// don't import a fixture-private constant. Mirrors what
// `makePlayer` defaults to, with `strength` overridable in the test.
const DEFAULT_STATS_FOR_TEST = {
  unity: 10,
  insight: 10,
  understanding: 10,
  lovingkindness: 10,
  strength: 10,
  harmony: 10,
  passion: 10,
  intellect: 10,
  intuition: 10,
  body: 10,
} as const;

describe('turnReducer — react sub-phase: react-retry', () => {
  it('returns to prep on a failed outcome and preserves cumulative cardBurns count', () => {
    // Set up a state that just resolved a failed challenge: pendingModifiers
    // already has the burns from the failed attempt; lastOutcome=fail.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [3, 7],
    });
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          cardBurns: [3],
        },
      },
    );
    const failedOutcome = {
      rolled: 1,
      statContribution: 10,
      modifierBreakdown: { assist: 0, cardBurn: 3, sparkBurn: 0 },
      total: 14,
      effectiveDC: 15,
      pass: false,
    };
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'challenge',
          challengeSubPhase: 'react',
          lastOutcome: failedOutcome,
        },
      },
      { kind: 'react-retry' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.challengeSubPhase).toBe('prep');
    expect(result.value.next.state.lastOutcome).toBeUndefined();
    // cardBurns preserved — player is stacking on top.
    expect(result.value.next.state.pendingModifiers.cardBurns).toEqual([3]);
  });

  it('rejects react-retry on a passed outcome (success path cannot retry)', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player] });
    const passedOutcome = {
      rolled: 18,
      statContribution: 10,
      modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
      total: 28,
      effectiveDC: 15,
      pass: true,
    };
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'challenge',
          challengeSubPhase: 'react',
          lastOutcome: passedOutcome,
        },
      },
      { kind: 'react-retry' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('react-retry-on-pass');
  });

  it('rejects react-retry outside the react sub-phase', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'react-retry' },
      RNG,
    );
    expect(result.ok).toBe(false);
  });

  it('rejects react-retry with chesed-hoarding-blocks-retry when hoardingFail is set (#332)', () => {
    const player = makePlayer({ id: 'p1', position: 'chesed', hand: [1, 2] });
    const failedOutcome: CheckOutcome = {
      rolled: 1,
      statContribution: 5,
      modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
      total: 6,
      effectiveDC: 13,
      pass: false,
    };
    const state = makeState(
      {},
      {
        players: [player],
        phase: 'challenge',
        challengeSubPhase: 'react',
        lastOutcome: failedOutcome,
        encounter: { sefirah: 'chesed', seed: 1, retryCount: 0, hoardingFail: true },
      },
    );
    const result = turnReducer({ state }, { kind: 'react-retry' }, RNG);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('chesed-hoarding-blocks-retry');
  });
});

describe('turnReducer — Chesed hoarding-fail: accept-setback applies +2 Separation (#332)', () => {
  it('accept-setback on hoarding-fail state → Separation +2 instead of +1', () => {
    const player = makePlayer({ id: 'p1', position: 'chesed', hand: [1, 2] });
    const failedOutcome: CheckOutcome = {
      rolled: 1,
      statContribution: 5,
      modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
      total: 6,
      effectiveDC: 13,
      pass: false,
    };
    const state = makeState(
      {},
      {
        players: [player],
        phase: 'challenge',
        challengeSubPhase: 'react',
        lastOutcome: failedOutcome,
        separation: 0,
        encounter: { sefirah: 'chesed', seed: 1, retryCount: 0, hoardingFail: true },
      },
    );
    const result = turnReducer({ state }, { kind: 'accept-setback', sefirah: 'chesed' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.separation).toBe(2);
  });
});

describe('turnReducer — react sub-phase: react-continue (#385)', () => {
  // #385 regression: pre-fix the engine had no event for pass + Continue
  // out of the `'challenge.react'` sub-phase. PlayScreen's pass branch
  // returned without dispatching, so the snapshot stayed at
  // `phase='challenge', challengeSubPhase='react'` indefinitely. The
  // modal then unmounted because the showChallenge gate also short-
  // circuited on `clearedSefirot.has(position)`, and the player had no
  // UI to advance. `react-continue` is the pass-path analogue of
  // `accept-setback`: clear sub-phase / pendingModifiers / lastOutcome /
  // encounter, and transition phase → 'draw'.
  const PASS_OUTCOME: CheckOutcome = {
    rolled: 18,
    statContribution: 10,
    modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
    total: 28,
    effectiveDC: 15,
    pass: true,
  };

  const FAIL_OUTCOME: CheckOutcome = {
    rolled: 1,
    statContribution: 10,
    modifierBreakdown: { assist: 0, cardBurn: 3, sparkBurn: 0 },
    total: 14,
    effectiveDC: 15,
    pass: false,
  };

  it('transitions phase → move and clears all challenge machinery on pass (#298)', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'challenge',
          challengeSubPhase: 'react',
          lastOutcome: PASS_OUTCOME,
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            cardBurns: [3],
          },
        },
      },
      { kind: 'react-continue' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.challengeSubPhase).toBeUndefined();
    expect(result.value.next.state.lastOutcome).toBeUndefined();
    expect(result.value.next.state.encounter).toBeUndefined();
    expect(result.value.next.state.lastAction).toBeUndefined();
    expect(result.value.next.state.pendingModifiers).toEqual(EMPTY_PENDING_MODIFIERS);
  });

  it('rejects react-continue when phase is not challenge', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'end',
          lastOutcome: PASS_OUTCOME,
        },
      },
      { kind: 'react-continue' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('wrong-phase');
    if (result.reason.kind !== 'wrong-phase') return;
    expect(result.reason.expected).toBe('challenge');
    expect(result.reason.actual).toBe('end');
  });

  it('rejects react-continue when sub-phase is not react', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'challenge',
          challengeSubPhase: 'prep',
        },
      },
      { kind: 'react-continue' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('wrong-sub-phase');
    if (result.reason.kind !== 'wrong-sub-phase') return;
    expect(result.reason.expected).toBe('react');
    expect(result.reason.actual).toBe('prep');
  });

  // #389: symmetry with `react-continue`. A confused or buggy
  // client that fires `accept-setback` mid-`prep` would otherwise
  // skip the encounter resolve entirely (Separation tick + phase
  // transition apply with no roll). Reachable through the UI?
  // No — EncounterScreen only renders the Accept Setback button
  // in the react sub-phase. Reachable through the wire format?
  // Yes, until this guard exists.
  it('rejects accept-setback when sub-phase is not react', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'challenge',
          challengeSubPhase: 'prep',
        },
      },
      { kind: 'accept-setback', sefirah: 'gevurah' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('wrong-sub-phase');
    if (result.reason.kind !== 'wrong-sub-phase') return;
    expect(result.reason.expected).toBe('react');
    expect(result.reason.actual).toBe('prep');
  });

  it('rejects react-continue when lastOutcome is a fail (callers should use accept-setback)', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'challenge',
          challengeSubPhase: 'react',
          lastOutcome: FAIL_OUTCOME,
        },
      },
      { kind: 'react-continue' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    // The pass-only branch — fail must route through accept-setback.
    expect(result.reason.kind).toBe('react-continue-on-fail');
  });

  it('rejects react-continue when lastOutcome is undefined', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'challenge',
          challengeSubPhase: 'react',
          lastOutcome: undefined,
        },
      },
      { kind: 'react-continue' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('react-continue-on-fail');
  });
});

describe('turnReducer — replace-state event', () => {
  it("replaces state wholesale, including the replacement state's phase machinery", () => {
    // Post-#227 review fix `phase` lives on `GameState`, so the
    // replace-state branch is now a wholesale state swap — the
    // replacement carries its own canonical phase, sub-phase, and
    // lastOutcome. Pin that the dispatcher-side reducer trusts the
    // replacement instead of carrying over the prior snapshot's view.
    const before = snapshotAt('challenge');
    // Replacement was started fresh, so phase defaults to 'move'.
    const replacement = makeFullGame({ playerCount: 3, seed: 99 });
    const result = turnReducer(before, { kind: 'replace-state', state: replacement }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state).toBe(replacement);
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.challengeSubPhase).toBeUndefined();
  });

  it("replaces state wholesale during react sub-phase, preserving the replacement state's lastOutcome", () => {
    // The replace-state branch is now a wholesale state swap: post-#227
    // review fix, `phase`, `challengeSubPhase`, and `lastOutcome` all
    // live on `GameState`, so a server-pushed snapshot already carries
    // the canonical phase machinery. The reducer trusts the
    // replacement and stops trying to splice the prior snapshot's
    // view back over it. The contract this test pins: when the
    // replacement state is in react with a failed lastOutcome, the
    // post-replace snapshot reflects exactly that — react phase,
    // failed lastOutcome — so the active player's UI can still call
    // `react-retry` based on truth, not a synthesized hint.
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const failedOutcome = {
      rolled: 1,
      statContribution: 10,
      modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
      total: 11,
      effectiveDC: 15,
      pass: false,
    };
    const before: TurnSnapshot = {
      state: {
        ...makeState({}, { players: [player], activePlayerId: 'p1' }),
        phase: 'challenge',
        challengeSubPhase: 'react',
        lastOutcome: failedOutcome,
      },
    };
    // Replacement state carries the same phase machinery (server
    // push of the same authoritative state); revealedCards adds the
    // observable diff we assert on.
    const replacement: typeof before.state = {
      ...before.state,
      revealedCards: new Set([5, 9]),
    };
    const result = turnReducer(before, { kind: 'replace-state', state: replacement }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('challenge');
    expect(result.value.next.state.challengeSubPhase).toBe('react');
    expect(result.value.next.state.lastOutcome?.pass).toBe(false);
    expect(result.value.next.state).toBe(replacement);
    expect(Array.from(result.value.next.state.revealedCards).sort()).toEqual([5, 9]);
  });

  it('subsequent events use the replaced state, not the original', () => {
    // Replace-state then end-turn. The end-turn must rotate
    // activePlayerId in the REPLACED state's player list, not the
    // original. Catches a regression that would re-snapshot from
    // the wrong state value.
    const original = makeFullGame({ playerCount: 2, seed: 1 });
    // Replacement is in 'end' phase so the next `end-turn` event lands.
    const replacementBase = makeFullGame({ playerCount: 4, seed: 99 }); // 4 players
    const replacement = { ...replacementBase, phase: 'end' as const };
    const replaced = turnReducer(
      { state: { ...original, phase: 'end' } },
      { kind: 'replace-state', state: replacement },
      RNG,
    );
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;

    const advanced = turnReducer(replaced.value.next, { kind: 'end-turn' }, RNG);
    expect(advanced.ok).toBe(true);
    if (!advanced.ok) return;
    // The new active id must be a player in REPLACEMENT, not original.
    const replacementIds = new Set(replacement.players.map((p) => p.id));
    expect(replacementIds.has(advanced.value.next.state.activePlayerId)).toBe(true);
  });
});

describe('turnReducer — no-active-player guard', () => {
  it.each([
    { kind: 'meditate' as const },
    { kind: 'move' as const, pathNumber: 32 },
    { kind: 'end-turn' as const },
  ])('rejects $kind when state.activePlayerId is not in state.players', (event) => {
    const corruptState = makeState(
      {},
      {
        players: [makePlayer({ id: 'p1' })],
        activePlayerId: 'ghost',
      },
    );
    // Pick a phase that would otherwise allow each event so we know
    // the rejection is due to no-active-player, not wrong-phase.
    const phase: TurnPhase = event.kind === 'move' || event.kind === 'meditate' ? 'move' : 'end';
    const result = turnReducer({ state: { ...corruptState, phase } }, event, RNG);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('no-active-player');
  });
});

describe('turnReducer — meditate draws 2 cards (capped at HAND_CAP) and stays in move (#503)', () => {
  // #128: design/mechanics.md § Drawing — meditate ALWAYS draws 2 cards
  // (even past HAND_CAP, with the over-cap excess reconciled at end-of-
  // turn via pendingDiscard). Pre-#128 the reducer advanced to 'draw'
  // phase without changing state; players who meditated then clicked
  // Draw saw nothing because drawToHand only refills toward
  // STARTING_HAND_SIZE (3) which they already had.
  //
  // #503: post-#503 Meditate stays at `'move'` so the player may
  // still play a card the same turn — the cards drawn by Meditate
  // are usable immediately. The once-per-turn cap (`meditatedThisTurn`)
  // stops Meditate from strictly dominating Move.
  it('adds 2 cards from the deck and stays in move phase', () => {
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [1, 2, 3, 4] });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        deck: [11, 12, 13, 14],
        discardPile: [],
      },
    );
    const result = turnReducer({ state: { ...state, phase: 'move' } }, { kind: 'meditate' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.next.state.players.find((p) => p.id === 'p1');
    expect(after?.hand).toEqual([1, 2, 3, 4, 11, 12]);
    // Phase stays at 'move' so the player can still play a card.
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.meditatedThisTurn).toBe(true);
  });

  it('draws past HAND_CAP and sets pendingDiscard for the over-cap excess (#291)', () => {
    // #291: meditate ALWAYS draws MEDITATE_DRAW (even past HAND_CAP).
    // Pre-#291 the reducer respected HAND_CAP and stopped at it, leaving
    // a softlocked at-cap player with no meditate affordance.
    //
    // #503 (post-fix): pendingDiscard is NOT set immediately on
    // Meditate — it's only set when the player tries to End turn with
    // hand > HAND_CAP. This lets a Meditate-then-Move flow that drops
    // back under cap proceed without any prompt.
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [1, 2, 3, 4, 5] });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        deck: [11, 12, 13],
        discardPile: [],
      },
    );
    const result = turnReducer({ state: { ...state, phase: 'move' } }, { kind: 'meditate' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.next.state.players.find((p) => p.id === 'p1');
    // Hand was 5 (= HAND_CAP): meditate draws BOTH cards (not just one).
    expect(after?.hand).toEqual([1, 2, 3, 4, 5, 11, 12]);
    // #503: pendingDiscard NOT set on Meditate; it fires on end-turn.
    expect(result.value.next.state.pendingDiscard).toBeUndefined();
  });

  it('meditate at HAND_CAP draws both cards but defers pendingDiscard to end-turn (#503)', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [1, 2, 3, 4, 5],
    });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        deck: [11, 12, 13],
        discardPile: [],
      },
    );
    const result = turnReducer({ state: { ...state, phase: 'move' } }, { kind: 'meditate' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.next.state.players.find((p) => p.id === 'p1');
    expect(after?.hand).toEqual([1, 2, 3, 4, 5, 11, 12]);
    // #503: pendingDiscard is NOT set immediately. The cap check
    // fires on end-turn instead.
    expect(result.value.next.state.pendingDiscard).toBeUndefined();
    expect(result.value.next.state.phase).toBe('move');
  });

  it('meditate from end phase stays in end phase and sets meditatedThisTurn (#287)', () => {
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [1, 2, 3] });
    const state = makeState(
      {},
      { players: [player], activePlayerId: 'p1', deck: [11, 12, 13], discardPile: [] },
    );
    const result = turnReducer({ state: { ...state, phase: 'end' } }, { kind: 'meditate' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const next = result.value.next.state;
    // Stays in end phase — player still ends their turn manually.
    expect(next.phase).toBe('end');
    expect(next.meditatedThisTurn).toBe(true);
    const after = next.players.find((p) => p.id === 'p1');
    expect(after?.hand).toEqual([1, 2, 3, 11, 12]);
  });

  it('meditate from end phase clears lastAction to suppress auto-advance (#287)', () => {
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [1, 2, 3] });
    const state = makeState(
      {},
      { players: [player], activePlayerId: 'p1', deck: [11, 12, 13], discardPile: [] },
    );
    const stateWithLastAction: GameState = {
      ...state,
      phase: 'end',
      lastAction: 'move-draw',
    };
    const result = turnReducer({ state: stateWithLastAction }, { kind: 'meditate' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // lastAction must be cleared so the PlayScreen auto-advance timer
    // doesn't fire while the player is reviewing their new cards.
    expect(result.value.next.state.lastAction).toBeUndefined();
  });

  it('second meditate from end phase is rejected with already-meditated (#287)', () => {
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [1, 2, 3] });
    const state = makeState(
      {},
      { players: [player], activePlayerId: 'p1', deck: [11, 12, 13], discardPile: [] },
    );
    const first = turnReducer({ state: { ...state, phase: 'end' } }, { kind: 'meditate' }, RNG);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = turnReducer(first.value.next, { kind: 'meditate' }, RNG);
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.reason.kind).toBe('already-meditated');
  });

  it('move (no challenge) then meditate — ordering is allowed (#297)', () => {
    // #297: lifting the ordering restriction. A player should be able to
    // Move first (landing in end phase after a no-challenge arrival) and
    // then Meditate in the same turn. Chains the two events through the
    // reducer to confirm the sequence succeeds end-to-end.
    const player = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [21, 1, 2], // card 21 = The World, path 32 (Malkuth↔Yesod)
      clearedSefirot: new Set(['yesod']), // skip challenge on arrival
    });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        deck: [10, 11, 12],
        discardPile: [],
      },
    );
    // Step 1: Move (Malkuth → Yesod, already cleared → no challenge → 'move').
    // #298: no-challenge arrivals stay in 'move' (not 'end').
    const moved = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'move', pathNumber: 32 },
      RNG,
    );
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.value.next.state.phase).toBe('move');
    expect(moved.value.next.state.players[0]?.position).toBe('yesod');
    // Step 2: Meditate from move phase — should succeed.
    const meditated = turnReducer(moved.value.next, { kind: 'meditate' }, RNG);
    expect(meditated.ok).toBe(true);
    if (!meditated.ok) return;
    // Phase stays 'move'; meditatedThisTurn flips true; hand grows.
    expect(meditated.value.next.state.phase).toBe('move');
    expect(meditated.value.next.state.meditatedThisTurn).toBe(true);
    const afterPlayer = meditated.value.next.state.players.find((p) => p.id === 'p1');
    // Started with 2 cards (21 was played), drew 2 → 4 total.
    expect(afterPlayer?.hand).toHaveLength(4);
  });

  it('end-turn with stale pendingDiscard skips the cap-check (#523)', () => {
    // #523 (deferred from #502/#503 review): the cap-check guard
    // `=== 0` is what stops the reducer from re-writing
    // `pendingDiscard` on each repeated end-turn click. Pin that
    // contract: with `pendingDiscard.count: 1` already pending AND
    // the active player still over `HAND_CAP`, end-turn must fall
    // straight through to `endTurnReducer`'s no-advance branch
    // (which returns the input state unchanged because
    // `pendingDiscard.count > 0`). Without the guard, a stale-
    // snapshot retry would silently reset the prompt to a fresh
    // excess count, surprising the UI / multiplayer wire.
    const p1 = makePlayer({
      id: 'p1',
      position: 'malkuth',
      // 6 cards = 1 over HAND_CAP (5).
      hand: [1, 2, 3, 4, 5, 6],
    });
    const p2 = makePlayer({ id: 'p2', position: 'malkuth', hand: [] });
    const stateWithStaleDiscard: GameState = {
      ...makeState(
        {},
        {
          players: [p1, p2],
          activePlayerId: 'p1',
          deck: [11, 12, 13],
          discardPile: [],
        },
      ),
      phase: 'end',
      pendingDiscard: { count: 1, requiredBy: 'end-of-turn' },
    };
    const result = turnReducer({ state: stateWithStaleDiscard }, { kind: 'end-turn' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Cap-check branch was skipped — pendingDiscard.count is the
    // pre-existing 1, not a freshly-computed excess (which would be
    // hand.length - HAND_CAP = 1 too, but for distinguishability
    // we'd want to assert object identity below).
    expect(result.value.next.state.pendingDiscard).toEqual({
      count: 1,
      requiredBy: 'end-of-turn',
    });
    // Seat did NOT rotate (no-advance branch).
    expect(result.value.next.state.activePlayerId).toBe('p1');
    // Phase preserved (input state passed through unchanged).
    expect(result.value.next.state.phase).toBe('end');
    // Object identity: `endTurnReducer` returns the input state
    // when `pendingDiscard.count > 0`; the reducer arm passes that
    // through (`turned === state`). Pinning identity makes a future
    // refactor that synthesizes a "structurally equal but new"
    // state visible — that subtle change would break the
    // `if (turned === state)` guard in BOTH `turn-machine.ts` (this
    // path) AND `lib/room-actions.ts` (the parallel multiplayer-
    // dispatcher path), which each call the engine primitive
    // directly and key off referential equality.
    expect(result.value.next.state).toBe(stateWithStaleDiscard);
  });

  it('end-turn after over-cap meditate sets pendingDiscard and refuses to advance (#503)', () => {
    // #503 acceptance: the cap check belongs on end-turn, not on
    // Meditate. A player who meditates over cap and immediately tries
    // to End the turn must be prompted to trim down to HAND_CAP first.
    const p1 = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [1, 2, 3, 4, 5],
    });
    const p2 = makePlayer({ id: 'p2', position: 'malkuth', hand: [] });
    const state = makeState(
      {},
      {
        players: [p1, p2],
        activePlayerId: 'p1',
        deck: [11, 12, 13],
        discardPile: [],
      },
    );
    const meditated = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'meditate' },
      RNG,
    );
    expect(meditated.ok).toBe(true);
    if (!meditated.ok) return;
    // Hand is now 7 (over cap by 2). Try to end the turn.
    const ended = turnReducer(meditated.value.next, { kind: 'end-turn' }, RNG);
    expect(ended.ok).toBe(true);
    if (!ended.ok) return;
    // Cap check fires: pendingDiscard.count = 2, seat does NOT advance.
    expect(ended.value.next.state.pendingDiscard).toEqual({
      count: 2,
      requiredBy: 'end-of-turn',
    });
    expect(ended.value.next.state.activePlayerId).toBe('p1');
    expect(ended.value.next.state.phase).toBe('move');
  });

  it('meditate-then-move that drops back to cap rotates without any prompt (#503)', () => {
    // #503 user-facing acceptance: Meditate from 4 → 6 cards, then
    // play a Move card (drops to 5), then End turn — no DiscardPrompt
    // ever fires. Pre-fix, Meditate set pendingDiscard immediately
    // even though the player was about to drop back under cap.
    const p1 = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [1, 2, 3, 21], // 4 cards including The World (path 32)
      clearedSefirot: new Set(['yesod']), // skip challenge for clarity
    });
    const p2 = makePlayer({ id: 'p2', position: 'malkuth', hand: [] });
    const state = makeState(
      {},
      {
        players: [p1, p2],
        activePlayerId: 'p1',
        deck: [11, 12, 13],
        discardPile: [],
      },
    );
    const meditated = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'meditate' },
      RNG,
    );
    expect(meditated.ok).toBe(true);
    if (!meditated.ok) return;
    // Hand grew to 6 (over cap), but no pendingDiscard.
    expect(meditated.value.next.state.players[0]?.hand.length).toBe(6);
    expect(meditated.value.next.state.pendingDiscard).toBeUndefined();
    // Play card 21 (path 32: malkuth ↔ yesod) — already cleared so
    // no challenge fires. Hand drops to 5 (back at cap).
    const moved = turnReducer(meditated.value.next, { kind: 'move', pathNumber: 32 }, RNG);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.value.next.state.players[0]?.hand.length).toBe(5);
    // #298: phase stays 'move' after no-challenge move. End Turn is
    // permitted because movedThisTurn=true.
    expect(moved.value.next.state.phase).toBe('move');
    // End turn — cap check sees hand at 5 (at cap), so no prompt;
    // seat rotates cleanly.
    const ended = turnReducer(moved.value.next, { kind: 'end-turn' }, RNG);
    expect(ended.ok).toBe(true);
    if (!ended.ok) return;
    expect(ended.value.next.state.activePlayerId).toBe('p2');
    expect(ended.value.next.state.pendingDiscard).toBeUndefined();
  });

  it('meditate under cap leaves pendingDiscard undefined (#291)', () => {
    // Sanity: existing happy path stays clean — no spurious
    // pendingDiscard when there is no over-cap excess.
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [1, 2] });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        deck: [11, 12, 13],
        discardPile: [],
      },
    );
    const result = turnReducer({ state: { ...state, phase: 'move' } }, { kind: 'meditate' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.next.state.players.find((p) => p.id === 'p1');
    expect(after?.hand).toEqual([1, 2, 11, 12]);
    expect(result.value.next.state.pendingDiscard).toBeUndefined();
  });
});

describe('turnReducer — lastAction discriminator (#292)', () => {
  // #292: the auto-advance timer (PlayScreen.tsx) reads `lastAction` to
  // decide whether to auto-rotate the seat. Pre-#298 a Move/Challenge
  // resolution stamped `lastAction: 'move-draw'` on `'end'`-phase entry.
  //
  // Post-#298: moves no longer transition to 'end' — the player stays in
  // 'move' and clicks End Turn. `lastAction` is therefore `undefined`
  // after a no-challenge move; `'move-draw'` is no longer produced by
  // any live code path. The auto-advance timer only fires from `'end'`
  // phase, which is now only reachable from legacy saved-state replay.
  it('no-challenge move → phase stays move, lastAction stays undefined (#298)', () => {
    // #298: moves stay in 'move'. The `lastAction` discriminator is not
    // set — players end their turns explicitly.
    const player = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [21],
      clearedSefirot: new Set(['yesod']),
    });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        deck: [11, 12, 13],
        discardPile: [],
      },
    );
    const moved = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'move', pathNumber: 32 },
      RNG,
    );
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.value.next.state.phase).toBe('move');
    expect(moved.value.next.state.lastAction).toBeUndefined();
  });

  it('end-turn clears lastAction so the next seat starts clean', () => {
    // Once the seat rotates, the discriminator from the prior turn must
    // not bleed into the next player's state.
    const initial = makeFullGame({ playerCount: 2, seed: 7 });
    const result = turnReducer(
      {
        state: {
          ...initial,
          phase: 'end',
          lastAction: 'move-draw',
        },
      },
      { kind: 'end-turn' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.lastAction).toBeUndefined();
  });
});

describe('turnReducer — discard event (#291)', () => {
  // #291: after a meditate over-cap, the UI sends a `discard` event
  // per card the player chooses to shed. The reducer routes through
  // the engine's `discard` reducer; phase stays 'end' so the player
  // can still hit End Turn.
  it('discards the named card and decrements pendingDiscard.count', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [1, 2, 3, 4, 5, 6, 11, 12],
    });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        pendingDiscard: { count: 2, requiredBy: 'end-of-turn' },
        discardPile: [],
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'end' } },
      { kind: 'discard', arcanum: 12 },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.next.state.players.find((p) => p.id === 'p1');
    expect(after?.hand).toEqual([1, 2, 3, 4, 5, 6, 11]);
    expect(result.value.next.state.pendingDiscard?.count).toBe(1);
    expect(result.value.next.state.discardPile).toEqual([12]);
  });

  it('clears pendingDiscard when the final card is discarded', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [1, 2, 3, 4, 5, 6, 11],
    });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        pendingDiscard: { count: 1, requiredBy: 'end-of-turn' },
        discardPile: [],
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'end' } },
      { kind: 'discard', arcanum: 11 },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.pendingDiscard).toBeUndefined();
  });
});

describe('turnReducer — start-of-turn refill on end-turn (#502)', () => {
  // #502: pre-#502 a discrete `'draw'` phase + `'draw'` event refilled
  // the OUTGOING player's hand at end-of-turn. The new contract folds
  // the refill into the `end-turn` event handler — the seat rotates
  // first, then the NEW active player's hand fills up. This closes the
  // gap between the player's evaluation moment and their decision
  // moment (pre-#502 the new card sat in the just-played player's
  // hand for an entire seat rotation before they could act on it).
  it("refills the new active player's hand toward STARTING_HAND_SIZE", () => {
    const p1 = makePlayer({ id: 'p1', position: 'malkuth', hand: [1, 2, 3] });
    const p2 = makePlayer({ id: 'p2', position: 'malkuth', hand: [5, 6] });
    const state = makeState(
      {},
      {
        players: [p1, p2],
        activePlayerId: 'p1',
        deck: [11, 12, 13, 14],
        discardPile: [],
      },
    );
    const result = turnReducer({ state: { ...state, phase: 'end' } }, { kind: 'end-turn' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.activePlayerId).toBe('p2');
    // p2's hand was 2 → STARTING_HAND_SIZE (3). p1's hand untouched.
    const newP2 = result.value.next.state.players.find((p) => p.id === 'p2');
    const newP1 = result.value.next.state.players.find((p) => p.id === 'p1');
    expect(newP2?.hand).toHaveLength(3);
    expect(newP1?.hand).toEqual([1, 2, 3]);
    expect(result.value.next.state.phase).toBe('move');
  });

  it('a hand already at STARTING_HAND_SIZE is left untouched (no double-draw)', () => {
    const p1 = makePlayer({ id: 'p1', position: 'malkuth', hand: [1] });
    const p2 = makePlayer({ id: 'p2', position: 'malkuth', hand: [5, 6, 7] });
    const state = makeState(
      {},
      {
        players: [p1, p2],
        activePlayerId: 'p1',
        deck: [11, 12, 13],
        discardPile: [],
      },
    );
    const result = turnReducer({ state: { ...state, phase: 'end' } }, { kind: 'end-turn' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const newP2 = result.value.next.state.players.find((p) => p.id === 'p2');
    expect(newP2?.hand).toEqual([5, 6, 7]);
    // Deck untouched — refill was a no-op for the at-cap player.
    expect(result.value.next.state.deck).toEqual([11, 12, 13]);
  });

  it('does not double-draw on turn 1 (the initial deal is the first draw)', () => {
    // Turn 1 has no preceding `end-turn`, so the start-of-turn refill
    // never fires. Player 0's hand stays at exactly the dealt
    // STARTING_HAND_SIZE on the very first move.
    const initial = makeFullGame({ playerCount: 2, seed: 7 });
    const firstActive = initial.players.find((p) => p.id === initial.activePlayerId);
    expect(firstActive?.hand).toHaveLength(3);
  });
});

describe('turnReducer — sub-phase teardown when phase leaves challenge', () => {
  it('clears challengeSubPhase, pendingModifiers, and lastOutcome on accept-setback', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          cardBurns: [3, 7],
        },
      },
    );
    const failedOutcome = {
      rolled: 1,
      statContribution: 10,
      modifierBreakdown: { assist: 0, cardBurn: 6, sparkBurn: 0 },
      total: 17,
      effectiveDC: 18,
      pass: false,
    };
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'challenge',
          challengeSubPhase: 'react',
          lastOutcome: failedOutcome,
        },
      },
      { kind: 'accept-setback', sefirah: 'gevurah' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // #298: accept-setback returns to 'move' so the player may keep moving.
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.challengeSubPhase).toBeUndefined();
    expect(result.value.next.state.lastOutcome).toBeUndefined();
    expect(result.value.next.state.pendingModifiers).toEqual({
      cardBurns: [],
      sparkBurns: [],
      assistRequests: [],
      nameCards: [],
      giftCards: [],
      declareDesires: [],
      dreamGuesses: [],
    });
  });
});

describe('turnReducer — edge cases: prep-remove-modifier value-equality', () => {
  it('does not consider spark-burns equal when sefirah matches but sourcePlayerId differs', () => {
    // The reducer must compare every field by value. Two staged
    // sparks with the same `sefirah` but different `sourcePlayerId`
    // are distinct entries — removing one must not remove the other.
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          sparkBurns: [
            { sefirah: 'hod', sourcePlayerId: 'p2' },
            { sefirah: 'hod', sourcePlayerId: 'p3' },
          ],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-remove-modifier',
        modifier: { kind: 'spark-burn', sefirah: 'hod', sourcePlayerId: 'p3' },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // p3's entry removed; p2's stays.
    expect(result.value.next.state.pendingModifiers.sparkBurns).toEqual([
      { sefirah: 'hod', sourcePlayerId: 'p2' },
    ]);
  });

  it('does not consider spark-burns equal when sourcePlayerId matches but sefirah differs', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah' });
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          sparkBurns: [
            { sefirah: 'hod', sourcePlayerId: 'p2' },
            { sefirah: 'netzach', sourcePlayerId: 'p2' },
          ],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-remove-modifier',
        modifier: { kind: 'spark-burn', sefirah: 'netzach', sourcePlayerId: 'p2' },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.pendingModifiers.sparkBurns).toEqual([
      { sefirah: 'hod', sourcePlayerId: 'p2' },
    ]);
  });
});

describe('turnReducer — edge cases: react-retry preserves prep state on top of failed resolve', () => {
  it('preserves pendingModifiers.cardBurns length across a failed resolve + retry', () => {
    // Simulate a full prep → fail → retry cycle. After the failed
    // resolve, pendingModifiers is cleared by prep-confirm. The
    // player then re-stages cards (potentially the same ones from
    // the prior attempt — they were never consumed because resolve
    // failed) before another prep-confirm. The retry path must NOT
    // drop the staged cards: it just transitions react → prep.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [3, 7],
    });
    // Start with an already-failed resolve: state has empty pending
    // modifiers (prep-confirm cleared them) and lastOutcome=fail.
    // Player has re-staged a card via prep-add-modifier before
    // calling react-retry — but per design § 6 the retry preserves
    // pendingModifiers from the moment of retry, NOT from before
    // the failed resolve. So we set up that scenario directly.
    const failedOutcome = {
      rolled: 1,
      statContribution: 10,
      modifierBreakdown: { assist: 0, cardBurn: 3, sparkBurn: 0 },
      total: 14,
      effectiveDC: 15,
      pass: false,
    };
    const state = makeState(
      {},
      {
        players: [player],
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          cardBurns: [3, 7], // player re-stacked both cards
        },
      },
    );
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'challenge',
          challengeSubPhase: 'react',
          lastOutcome: failedOutcome,
        },
      },
      { kind: 'react-retry' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.challengeSubPhase).toBe('prep');
    // Cumulative count survives.
    expect(result.value.next.state.pendingModifiers.cardBurns).toEqual([3, 7]);
  });
});

describe('turnReducer — edge cases: full pass → teardown goes through react-continue', () => {
  // After a successful prep-confirm the snapshot is at
  // (phase=challenge, sub-phase=react, lastOutcome=pass). The pass
  // path out is `react-continue` (#385). `accept-setback` from this
  // state is rejected since #347: a setback moves the player and
  // returns a card, so it needs a failed roll. Before #347 it was
  // accepted and only tore the sub-phase down.
  it('rejects accept-setback after a passed challenge; react-continue clears the challenge machinery', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      stats: {
        unity: 10,
        insight: 10,
        understanding: 10,
        lovingkindness: 10,
        strength: 12,
        harmony: 10,
        passion: 10,
        intellect: 10,
        intuition: 10,
        body: 10,
      },
    });
    let snap: TurnSnapshot = {
      state: {
        ...makeState({}, { players: [player] }),
        phase: 'challenge',
        challengeSubPhase: 'prep',
      },
    };
    const confirm = turnReducer(
      snap,
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        outcome: {
          rolled: 18,
          statContribution: 12,
          modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
          total: 30,
          effectiveDC: 15,
          pass: true,
        },
      },
      RNG,
    );
    expect(confirm.ok).toBe(true);
    if (!confirm.ok) return;
    snap = confirm.value.next;
    // Now in react with pass.
    const setback = turnReducer(snap, { kind: 'accept-setback', sefirah: 'gevurah' }, RNG);
    expect(setback.ok).toBe(false);
    if (setback.ok) return;
    expect(setback.reason.kind).toBe('accept-setback-on-pass');

    const done = turnReducer(snap, { kind: 'react-continue' }, RNG);
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.value.next.state.phase).not.toBe('challenge');
    expect(done.value.next.state.challengeSubPhase).toBeUndefined();
    expect(done.value.next.state.lastOutcome).toBeUndefined();
    expect(done.value.next.state.pendingModifiers).toEqual({
      cardBurns: [],
      sparkBurns: [],
      assistRequests: [],
      nameCards: [],
      giftCards: [],
      declareDesires: [],
      dreamGuesses: [],
    });
  });
});

describe('turnReducer — edge cases: prep-confirm fail preserves pendingModifiers across react-retry', () => {
  // Design § 6 / encounter-prep-phase.md: on a failed roll, the
  // staged card-burns / spark-burns / assist-requests must SURVIVE
  // back into prep so the player sees the cumulative stack ("3
  // cards burned, +9 modifier") and decides whether to add more.
  // Cleared-on-fail would drop the stack and break the rhythm.
  //
  // This test drives the full add → confirm(fail) → retry → add
  // round-trip with no pre-loaded snapshot shortcuts.
  it('cumulative card-burn stack survives prep-confirm(fail) → react-retry → prep-add-modifier', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [3, 7, 11],
    });
    let snap: TurnSnapshot = {
      state: {
        ...makeState({}, { players: [player], activePlayerId: 'p1' }),
        phase: 'challenge',
        challengeSubPhase: 'prep',
      },
    };

    // Stage card 3.
    const add1 = turnReducer(
      snap,
      { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 3 } },
      RNG,
    );
    expect(add1.ok).toBe(true);
    if (!add1.ok) return;
    snap = add1.value.next;

    // Stage card 7.
    const add2 = turnReducer(
      snap,
      { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 7 } },
      RNG,
    );
    expect(add2.ok).toBe(true);
    if (!add2.ok) return;
    snap = add2.value.next;

    expect(snap.state.pendingModifiers.cardBurns).toEqual([3, 7]);

    // Confirm with a forced-fail outcome.
    const confirm = turnReducer(
      snap,
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        outcome: {
          rolled: 1,
          statContribution: 10,
          modifierBreakdown: { assist: 0, cardBurn: 6, sparkBurn: 0 },
          total: 17,
          effectiveDC: 25, // forces fail regardless of stat
          pass: false,
        },
      },
      RNG,
    );
    expect(confirm.ok).toBe(true);
    if (!confirm.ok) return;
    snap = confirm.value.next;

    // After fail: in react with the failed outcome, AND the
    // pendingModifiers stack survives (this is the assertion the
    // pre-fix reducer would fail — it cleared the stack).
    expect(snap.state.phase).toBe('challenge');
    expect(snap.state.challengeSubPhase).toBe('react');
    expect(snap.state.lastOutcome?.pass).toBe(false);
    expect(snap.state.pendingModifiers.cardBurns).toEqual([3, 7]);

    // Retry → back to prep, stack still intact.
    const retry = turnReducer(snap, { kind: 'react-retry' }, RNG);
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    snap = retry.value.next;
    expect(snap.state.phase).toBe('challenge');
    expect(snap.state.challengeSubPhase).toBe('prep');
    expect(snap.state.pendingModifiers.cardBurns).toEqual([3, 7]);

    // Stage another card on top of the surviving stack.
    const add3 = turnReducer(
      snap,
      { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 11 } },
      RNG,
    );
    expect(add3.ok).toBe(true);
    if (!add3.ok) return;
    snap = add3.value.next;

    // The stack grew — three burns now in play.
    expect(snap.state.pendingModifiers.cardBurns).toEqual([3, 7, 11]);
  });
});

// #334 — `design/per-sefirah-mechanics.md` § 2.6 (b): the encounter
// envelope is a per-encounter scratch space that surfaces on
// `GameState.encounter` for the duration of a single challenge cycle.
//
// Lifecycle pinned by these tests:
//   - Init: at `move` → `challenge` transition (entry to prep).
//   - Mutate: on `react-retry`, `retryCount` increments; the dream
//     pillar (Yesod) is re-seeded so a missed guess can't be reused.
//   - Clear: when the encounter ends — pass at `prep-confirm` or
//     `accept-setback`. Both move phase out of `'challenge'` (or, in
//     the pass case, mark the encounter complete) and the envelope
//     is gone from the next snapshot.
//
// Surface only — no specific Sefirah mechanic logic. The envelope
// fields exist so downstream per-Sefirah tickets (Hod Word-Match,
// Yesod Dream-Peek, etc.) can consume them; this ticket pins SHAPE.
describe('turnReducer — encounter envelope lifecycle (#334)', () => {
  it('initializes encounter envelope on move → challenge with sefirah, seed, retryCount: 0', () => {
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [21] });
    const state = makeState({}, { players: [player] });
    const before: TurnSnapshot = { state: { ...state, phase: 'move' } };
    const result = turnReducer(before, { kind: 'move', pathNumber: 32 }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('challenge');
    expect(result.value.next.state.encounter).toBeDefined();
    const env = result.value.next.state.encounter;
    if (!env) return;
    // Envelope sefirah matches arrival.
    expect(env.sefirah).toBe('yesod');
    // Seed is a finite, deterministic integer (specific value is an
    // implementation detail of the hash; only the shape matters here).
    expect(typeof env.seed).toBe('number');
    expect(Number.isFinite(env.seed)).toBe(true);
    expect(Number.isInteger(env.seed)).toBe(true);
    // Retry counter starts at 0 (per ticket; design doc has it as
    // optional Yesod-only — we make it required-zero for uniformity
    // so any future consumer can read it without a ?? 0 dance).
    expect(env.retryCount).toBe(0);
  });

  it('does not set encounter when move lands on already-cleared Sefirah', () => {
    // Already-cleared arrival skips the challenge phase, so no
    // encounter is initialized. #298: phase stays 'move'.
    const player = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [21],
      clearedSefirot: new Set(['yesod']),
    });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'move', pathNumber: 32 },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.encounter).toBeUndefined();
  });

  it('seed is deterministic for the same input state', () => {
    // Replay-determinism (per § 3.6 Yesod): same game history hashes
    // to the same envelope seed.
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [21] });
    const state = makeState({}, { players: [player] });
    const before: TurnSnapshot = { state: { ...state, phase: 'move' } };
    const r1 = turnReducer(before, { kind: 'move', pathNumber: 32 }, RNG);
    const r2 = turnReducer(before, { kind: 'move', pathNumber: 32 }, RNG);
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;
    expect(r1.value.next.state.encounter?.seed).toBe(r2.value.next.state.encounter?.seed);
  });

  it('seed varies when any of the digest inputs change', () => {
    // The deterministic-seed test above pins the "same in → same out"
    // half of the contract. This pins the other half: a refactor that
    // dropped a digest field (e.g. stopped folding `illumination` into
    // the hash) would still pass the deterministic test but silently
    // collapse the input space. Pinning "different inputs → different
    // seeds" across a few representative field changes catches that.
    const move = (s: ReturnType<typeof makeState>) => {
      const r = turnReducer(
        { state: { ...s, phase: 'move' } },
        { kind: 'move', pathNumber: 32 },
        RNG,
      );
      if (!r.ok) throw new Error('move failed in fixture');
      return r.value.next.state.encounter?.seed;
    };

    const baseSeed = move(
      makeState(
        {},
        {
          players: [makePlayer({ id: 'p1', position: 'malkuth', hand: [21] })],
          illumination: 0,
          separation: 0,
        },
      ),
    );

    // (a) Different player roster size.
    const seedRoster = move(
      makeState(
        {},
        {
          players: [
            makePlayer({ id: 'p1', position: 'malkuth', hand: [21] }),
            makePlayer({ id: 'p2', position: 'malkuth' }),
          ],
          illumination: 0,
          separation: 0,
        },
      ),
    );
    expect(seedRoster).not.toBe(baseSeed);

    // (b) Different illumination tally.
    const seedIllum = move(
      makeState(
        {},
        {
          players: [makePlayer({ id: 'p1', position: 'malkuth', hand: [21] })],
          illumination: 4,
          separation: 0,
        },
      ),
    );
    expect(seedIllum).not.toBe(baseSeed);

    // (c) Different separation tally.
    const seedSep = move(
      makeState(
        {},
        {
          players: [makePlayer({ id: 'p1', position: 'malkuth', hand: [21] })],
          illumination: 0,
          separation: 3,
        },
      ),
    );
    expect(seedSep).not.toBe(baseSeed);
  });

  it('react-retry increments retryCount and preserves sefirah / seed', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [21] /* #345: react-retry needs something to burn */,
      stats: {
        unity: 1,
        insight: 1,
        understanding: 1,
        lovingkindness: 1,
        strength: 1,
        harmony: 1,
        passion: 1,
        intellect: 1,
        intuition: 1,
        body: 1,
      },
    });
    const state = makeState(
      {},
      {
        players: [player],
        // Seed an envelope as if a prior `move` initialized it.
        encounter: { sefirah: 'gevurah', seed: 12345, retryCount: 0 },
      },
    );
    const failedOutcome: CheckOutcome = {
      rolled: 1,
      statContribution: 1,
      modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
      total: 2,
      effectiveDC: 18,
      pass: false,
    };
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'challenge',
          challengeSubPhase: 'react',
          lastOutcome: failedOutcome,
        },
      },
      { kind: 'react-retry' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const env = result.value.next.state.encounter;
    expect(env).toBeDefined();
    if (!env) return;
    expect(env.sefirah).toBe('gevurah');
    expect(env.seed).toBe(12345); // Seed is stable across retries.
    expect(env.retryCount).toBe(1); // Incremented.
  });

  it('accept-setback clears the encounter envelope', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah', hand: [] });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'gevurah', seed: 9876, retryCount: 0 },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'react' } },
      { kind: 'accept-setback', sefirah: 'gevurah' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // #298: returns to 'move' instead of 'end'.
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.encounter).toBeUndefined();
  });

  it('passing prep-confirm clears the encounter envelope', () => {
    // On a successful resolution the encounter is "done" — the
    // envelope falls away with the rest of the prep machinery so
    // a stale envelope can't bleed into a later challenge.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [],
      stats: {
        unity: 10,
        insight: 10,
        understanding: 10,
        lovingkindness: 10,
        strength: 12,
        harmony: 10,
        passion: 10,
        intellect: 10,
        intuition: 10,
        body: 10,
      },
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'gevurah', seed: 555, retryCount: 0 },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        outcome: {
          rolled: 18,
          statContribution: 12,
          modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
          total: 30,
          effectiveDC: 15,
          pass: true,
        },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Phase stays in 'challenge' / 'react' on pass (an external
    // transition advances to 'draw'); the envelope clears NOW because
    // the encounter has resolved successfully.
    expect(result.value.next.state.encounter).toBeUndefined();
  });

  it('failing prep-confirm preserves the encounter envelope (retry will increment it)', () => {
    // Symmetry with `pendingModifiers`: on a failed roll the prep
    // machinery (including the envelope) survives so a `react-retry`
    // can mutate it (retryCount++ etc.) without re-init.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [],
      stats: {
        unity: 1,
        insight: 1,
        understanding: 1,
        lovingkindness: 1,
        strength: 1,
        harmony: 1,
        passion: 1,
        intellect: 1,
        intuition: 1,
        body: 1,
      },
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'gevurah', seed: 4242, retryCount: 0 },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-confirm',
        sefirah: 'gevurah',
        outcome: {
          rolled: 1,
          statContribution: 1,
          modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
          total: 2,
          effectiveDC: 18,
          pass: false,
        },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const env = result.value.next.state.encounter;
    expect(env).toBeDefined();
    if (!env) return;
    expect(env.sefirah).toBe('gevurah');
    expect(env.seed).toBe(4242);
    expect(env.retryCount).toBe(0); // Not incremented yet — react-retry does that.
  });
});

// #354 — `design/per-sefirah-mechanics.md` § 3.6: Yesod Dream-Peek seeds
// a `dreamPillar` on the encounter envelope at envelope init AND
// re-seeds on react-retry. The seed source is `state.encounter.seed +
// state.encounter.retryCount` per § 3.6 "Seed source (S5 fix)". Both
// halves of the C4 retry-exploit fix live in the reducer:
//   - rule 1 (hide-on-miss) lives in engine/checks.ts (covered there).
//   - rule 2 (re-seed-on-retry) lives in this reducer — these tests
//     pin that the pillar is derived at init and re-derived on retry,
//     deterministic for the same seed and well-distributed across
//     pillars when seeds vary.
describe('turnReducer — Yesod Dream-Peek seeding (#354)', () => {
  it('move → challenge at Yesod populates encounter.dreamPillar from the envelope seed', () => {
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [21] });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'move' } },
      // path 32 = Yesod ↔ Malkuth (per data/paths.ts).
      { kind: 'move', pathNumber: 32 },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const env = result.value.next.state.encounter;
    expect(env).toBeDefined();
    if (!env) return;
    expect(env.sefirah).toBe('yesod');
    // The pillar must be one of the three valid values — not undefined,
    // not a stray string. § 3.6 specifies the picker output.
    expect(['mercy', 'severity', 'balance']).toContain(env.dreamPillar);
  });

  it('move → challenge at a non-Yesod Sefirah leaves dreamPillar undefined', () => {
    // Defensive: only Yesod populates `dreamPillar`. A leftover from a
    // generic "set the pillar everywhere" refactor would silently leak
    // a Yesod-only field onto unrelated encounters and downstream
    // checks (e.g. the "non-Yesod with stale dream-guess" engine test).
    //
    // Path 30 = Hod ↔ Yesod (arcanum 19, Sun). Player starts at Yesod
    // with arcanum 19 in hand → arrives at Hod.
    const player = makePlayer({ id: 'p1', position: 'yesod', hand: [19] });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'move', pathNumber: 30 },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const env = result.value.next.state.encounter;
    expect(env).toBeDefined();
    if (!env) return;
    expect(env.sefirah).toBe('hod');
    expect(env.dreamPillar).toBeUndefined();
  });

  it('dreamPillar derivation is deterministic for the same envelope seed', () => {
    // Replay determinism: the same digest inputs hash to the same seed,
    // and the same seed maps to the same pillar. Two identical move
    // events on identical state must produce identical pillars.
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [21] });
    const state = makeState({}, { players: [player] });
    const before: TurnSnapshot = { state: { ...state, phase: 'move' } };
    const r1 = turnReducer(before, { kind: 'move', pathNumber: 32 }, RNG);
    const r2 = turnReducer(before, { kind: 'move', pathNumber: 32 }, RNG);
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;
    expect(r1.value.next.state.encounter?.dreamPillar).toBe(
      r2.value.next.state.encounter?.dreamPillar,
    );
  });

  it('react-retry at Yesod re-seeds dreamPillar (typically different from the first attempt)', () => {
    // Per § 3.6 rule 2: a missed first-attempt pillar must NOT carry
    // over to the retry. The reducer increments retryCount AND
    // re-derives `dreamPillar` from `seed + retryCount`. We pin a seed
    // where the re-derive picks a different pillar than the original;
    // this catches the regression where the reducer increments retryCount
    // but forgets to re-derive (the pillar would stay the same and a
    // miss-then-retry could exploit a leaked answer).
    //
    // Strategy: try a handful of seeds, find one that yields a
    // different post-retry pillar. (Not all seeds will — for any given
    // seed, there's a 1/3 chance the pillar collides on the next index.
    // We assert the existence of seeds that change, which is the
    // load-bearing property: re-seeding HAPPENS, not just retryCount++.)
    function pillarAfterRetry(seed: number): {
      readonly initial: string | undefined;
      readonly afterRetry: string | undefined;
    } {
      const player = makePlayer({
        id: 'p1',
        position: 'yesod',
        hand: [21] /* #345: react-retry needs something to burn */,
      });
      const failedOutcome: CheckOutcome = {
        rolled: 1,
        statContribution: 1,
        modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
        total: 2,
        effectiveDC: 12,
        pass: false,
      };
      // We bypass the move arm and seed an envelope with the exact seed
      // we want to test. The reducer does the per-mechanic re-derivation
      // on react-retry, so we supply an initial pillar that matches what
      // the seed would produce — but the reducer should ignore that
      // and re-derive from `seed + retryCount`.
      const initialPillarBySeed = (s: number): 'mercy' | 'severity' | 'balance' => {
        const idx = seededRng(s).int(0, 2);
        const pillars = ['mercy', 'severity', 'balance'] as const;
        const p = pillars[idx];
        if (p === undefined) {
          throw new Error(`initialPillarBySeed: idx ${idx} out of range`);
        }
        return p;
      };
      const initial = initialPillarBySeed(seed);
      const state = makeState(
        {},
        {
          players: [player],
          encounter: {
            sefirah: 'yesod',
            seed,
            retryCount: 0,
            dreamPillar: initial,
          },
          phase: 'challenge',
          challengeSubPhase: 'react',
          lastOutcome: failedOutcome,
        },
      );
      const result = turnReducer({ state }, { kind: 'react-retry' }, RNG);
      if (!result.ok) {
        return { initial, afterRetry: undefined };
      }
      return {
        initial,
        afterRetry: result.value.next.state.encounter?.dreamPillar,
      };
    }
    // Try several seeds; at least one must produce a different post-
    // retry pillar (otherwise the reducer is not re-deriving — it's
    // just keeping the old value).
    const observed: { initial: string | undefined; afterRetry: string | undefined }[] = [];
    for (let s = 1; s <= 20; s++) {
      observed.push(pillarAfterRetry(s));
    }
    // All retries must produce a defined pillar (re-seed didn't leave
    // it undefined).
    for (const { afterRetry } of observed) {
      expect(['mercy', 'severity', 'balance']).toContain(afterRetry);
    }
    // At least one seed must produce a DIFFERENT post-retry pillar
    // — load-bearing for "re-seeding actually happens".
    const anyDiffers = observed.some(({ initial, afterRetry }) => initial !== afterRetry);
    expect(anyDiffers).toBe(true);
  });

  it('react-retry at Yesod: dreamPillar derived from seed + retryCount (deterministic)', () => {
    // Pin the deterministic contract: the post-retry pillar equals
    // the picker output for `seed + retryCount`. This documents the
    // exact derivation rule (design § 3.6) so a refactor that
    // accidentally changes the formula (e.g. uses just `seed` or
    // `seed * retryCount`) is caught.
    const seed = 1;
    const player = makePlayer({
      id: 'p1',
      position: 'yesod',
      hand: [21] /* #345: react-retry needs something to burn */,
    });
    const failedOutcome: CheckOutcome = {
      rolled: 1,
      statContribution: 1,
      modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
      total: 2,
      effectiveDC: 12,
      pass: false,
    };
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'yesod', seed, retryCount: 0 },
        phase: 'challenge',
        challengeSubPhase: 'react',
        lastOutcome: failedOutcome,
      },
    );
    const result = turnReducer({ state }, { kind: 'react-retry' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const env = result.value.next.state.encounter;
    expect(env?.retryCount).toBe(1);
    // Independent re-derivation matches the engine's: seed + retryCount = 2.
    const expected = (['mercy', 'severity', 'balance'] as const)[seededRng(seed + 1).int(0, 2)];
    expect(env?.dreamPillar).toBe(expected);
  });

  it('react-retry at a non-Yesod Sefirah does NOT touch dreamPillar', () => {
    // Defensive: re-seeding is gated on `state.encounter.sefirah ===
    // 'yesod'`. A regression that re-derives unconditionally would
    // mint a Yesod-only field onto unrelated encounters.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [21] /* #345: react-retry needs something to burn */,
    });
    const failedOutcome: CheckOutcome = {
      rolled: 1,
      statContribution: 1,
      modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
      total: 2,
      effectiveDC: 18,
      pass: false,
    };
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'gevurah', seed: 9999, retryCount: 0 },
        phase: 'challenge',
        challengeSubPhase: 'react',
        lastOutcome: failedOutcome,
      },
    );
    const result = turnReducer({ state }, { kind: 'react-retry' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const env = result.value.next.state.encounter;
    expect(env?.sefirah).toBe('gevurah');
    expect(env?.retryCount).toBe(1);
    expect(env?.dreamPillar).toBeUndefined();
  });
});

// #334 — `design/per-sefirah-mechanics.md` § 2.7: four new PrepModifier
// variants. Surface only — the actual mechanic logic (Hod scoring,
// Chesed gift transfer, Netzach desire stat-bonus, Yesod dream
// comparison) ships as separate downstream tickets that consume this
// surface. Tests pin shape:
//   - add: stages the modifier on `pendingModifiers`.
//   - remove: un-stages by equality fields per § 2.7 table.
//   - confirm: clears the staged modifier from `pendingModifiers`
//     (consumed regardless of pass/fail per § 2.7 "Consumption note").
describe('turnReducer — new PrepModifier variants (#334)', () => {
  describe('name-card (Hod)', () => {
    it('add: stages a name-card modifier with the named arcanum', () => {
      const player = makePlayer({ id: 'p1', position: 'hod', hand: [4] });
      const state = makeState({}, { players: [player] });
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        { kind: 'prep-add-modifier', modifier: { kind: 'name-card', arcanum: 4 } },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.next.state.pendingModifiers.nameCards).toEqual([4]);
    });

    it('add: rejects a second name-card with prep-cap-exceeded (max one per encounter, § 3.1)', () => {
      // Design § 3.1: "Only one `name-card` modifier may be staged per
      // encounter (the reducer rejects a second add)." A player can
      // `prep-remove-modifier` and re-stage with a different arcanum
      // before confirm, but stacking two simultaneous guesses is rejected.
      const player = makePlayer({ id: 'p1', position: 'hod' });
      const state = makeState(
        {},
        {
          players: [player],
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            nameCards: [4],
          },
        },
      );
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'name-card', arcanum: 7 },
        },
        RNG,
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason.kind).toBe('prep-cap-exceeded');
      if (result.reason.kind !== 'prep-cap-exceeded') return;
      expect(result.reason.cap).toBe(1);
    });

    it('remove: un-stages by arcanum equality', () => {
      const player = makePlayer({ id: 'p1', position: 'hod' });
      const state = makeState(
        {},
        {
          players: [player],
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            nameCards: [4],
          },
        },
      );
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        { kind: 'prep-remove-modifier', modifier: { kind: 'name-card', arcanum: 4 } },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.next.state.pendingModifiers.nameCards).toEqual([]);
    });

    it('confirm: clears the staged name-card from pendingModifiers regardless of pass/fail', () => {
      // Per § 2.7 "Consumption note": name-card is consumed at
      // prep-confirm whether or not the roll matched.
      const player = makePlayer({
        id: 'p1',
        position: 'hod',
        stats: {
          unity: 10,
          insight: 10,
          understanding: 10,
          lovingkindness: 10,
          strength: 10,
          harmony: 10,
          passion: 10,
          intellect: 12,
          intuition: 10,
          body: 10,
        },
      });
      const state = makeState(
        {},
        {
          players: [player],
          encounter: { sefirah: 'hod', seed: 1, retryCount: 0 },
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            nameCards: [4],
          },
        },
      );
      const failOutcome: CheckOutcome = {
        rolled: 1,
        statContribution: 12,
        modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
        total: 13,
        effectiveDC: 18,
        pass: false,
      };
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        { kind: 'prep-confirm', sefirah: 'hod', outcome: failOutcome },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // Even on fail, the staged name-card is gone (§ 2.7 — retry
      // requires a fresh re-stage). Note this differs from card-burn
      // which is cumulative on retry.
      expect(result.value.next.state.pendingModifiers.nameCards).toEqual([]);
    });
  });

  describe('gift-card (Chesed)', () => {
    it('add: stages a gift-card modifier with arcanum + recipientId', () => {
      const ally = makePlayer({ id: 'p2', position: 'chesed' });
      const player = makePlayer({ id: 'p1', position: 'chesed', hand: [4] });
      const state = makeState({}, { players: [player, ally] });
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'gift-card', arcanum: 4, recipientId: 'p2' },
        },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.next.state.pendingModifiers.giftCards).toEqual([
        { arcanum: 4, recipientId: 'p2' },
      ]);
    });

    it('add: rejects a gift of a card a setback returned this turn (#347)', () => {
      // The Sun (19) is in hand but locked until the next turn; the
      // Emperor (4) can be given.
      const ally = makePlayer({ id: 'p2', position: 'chesed' });
      const player = makePlayer({ id: 'p1', position: 'chesed', hand: [19, 4] });
      const state = makeState(
        {},
        {
          players: [player, ally],
          setbackCardsThisTurn: [19],
          phase: 'challenge',
          challengeSubPhase: 'prep',
        },
      );
      const locked = turnReducer(
        { state },
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'gift-card', arcanum: 19, recipientId: 'p2' },
        },
        RNG,
      );
      expect(locked.ok).toBe(false);
      if (locked.ok) return;
      expect(locked.reason.kind).toBe('gift-card-not-in-hand');

      const free = turnReducer(
        { state },
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'gift-card', arcanum: 4, recipientId: 'p2' },
        },
        RNG,
      );
      expect(free.ok).toBe(true);
    });

    it('add: rejects a gift of a card not in hand, or of more copies than are held (#347)', () => {
      const ally = makePlayer({ id: 'p2', position: 'chesed' });
      const third = makePlayer({ id: 'p3', position: 'chesed' });
      const player = makePlayer({ id: 'p1', position: 'chesed', hand: [4] });
      const state = makeState(
        {},
        { players: [player, ally, third], phase: 'challenge', challengeSubPhase: 'prep' },
      );
      const absent = turnReducer(
        { state },
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'gift-card', arcanum: 7, recipientId: 'p2' },
        },
        RNG,
      );
      expect(absent.ok).toBe(false);
      if (absent.ok) return;
      expect(absent.reason.kind).toBe('gift-card-not-in-hand');

      const first = turnReducer(
        { state },
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'gift-card', arcanum: 4, recipientId: 'p2' },
        },
        RNG,
      );
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const second = turnReducer(
        first.value.next,
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'gift-card', arcanum: 4, recipientId: 'p3' },
        },
        RNG,
      );
      expect(second.ok).toBe(false);
      if (second.ok) return;
      expect(second.reason.kind).toBe('gift-card-not-in-hand');
    });

    it('remove: un-stages by arcanum AND recipientId equality', () => {
      // Two staged gifts of the same arcanum to different recipients
      // remove independently — equality is the (arcanum, recipientId)
      // pair per § 2.7.
      const player = makePlayer({ id: 'p1', position: 'chesed' });
      const state = makeState(
        {},
        {
          players: [player, makePlayer({ id: 'p2' }), makePlayer({ id: 'p3' })],
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            giftCards: [
              { arcanum: 4, recipientId: 'p2' },
              { arcanum: 4, recipientId: 'p3' },
            ],
          },
        },
      );
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        {
          kind: 'prep-remove-modifier',
          modifier: { kind: 'gift-card', arcanum: 4, recipientId: 'p2' },
        },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // Only the (4, p2) entry removed; (4, p3) survives.
      expect(result.value.next.state.pendingModifiers.giftCards).toEqual([
        { arcanum: 4, recipientId: 'p3' },
      ]);
    });

    it('confirm: clears all staged gift-cards from pendingModifiers', () => {
      const player = makePlayer({
        id: 'p1',
        position: 'chesed',
        stats: {
          unity: 10,
          insight: 10,
          understanding: 10,
          lovingkindness: 12,
          strength: 10,
          harmony: 10,
          passion: 10,
          intellect: 10,
          intuition: 10,
          body: 10,
        },
      });
      const state = makeState(
        {},
        {
          players: [player, makePlayer({ id: 'p2' })],
          encounter: { sefirah: 'chesed', seed: 1, retryCount: 0 },
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            giftCards: [{ arcanum: 4, recipientId: 'p2' }],
          },
        },
      );
      const passOutcome: CheckOutcome = {
        rolled: 18,
        statContribution: 12,
        modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
        total: 30,
        effectiveDC: 15,
        pass: true,
      };
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        { kind: 'prep-confirm', sefirah: 'chesed', outcome: passOutcome },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.next.state.pendingModifiers.giftCards).toEqual([]);
    });
  });

  describe('declare-desire (Netzach)', () => {
    it('add: stages a declare-desire modifier with the named sefirah', () => {
      const player = makePlayer({ id: 'p1', position: 'netzach' });
      const state = makeState({}, { players: [player] });
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'declare-desire', sefirah: 'tiferet' },
        },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.next.state.pendingModifiers.declareDesires).toEqual(['tiferet']);
    });

    it('add: rejects a second declare-desire with prep-cap-exceeded (max one per run, § 3.5)', () => {
      // Design § 2.7 surface table, § 3.5 row: "Max one per run, locks."
      // The pre-confirm cap mirrors § 3.1 (name-card) and § 3.6 (dream-
      // guess). The post-confirm lock is enforced separately via
      // activePlayer.declaredDesire (permanent, never cleared) — that
      // path is unchanged. A player can prep-remove-modifier and re-
      // stage a different sefirah before confirm, but stacking two
      // simultaneous declarations is rejected.
      const player = makePlayer({ id: 'p1', position: 'netzach' });
      const state = makeState(
        {},
        {
          players: [player],
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            declareDesires: ['tiferet'],
          },
        },
      );
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'declare-desire', sefirah: 'gevurah' },
        },
        RNG,
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason.kind).toBe('prep-cap-exceeded');
      if (result.reason.kind !== 'prep-cap-exceeded') return;
      expect(result.reason.cap).toBe(1);
    });

    it('remove: un-stages by sefirah equality', () => {
      const player = makePlayer({ id: 'p1', position: 'netzach' });
      const state = makeState(
        {},
        {
          players: [player],
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            declareDesires: ['tiferet'],
          },
        },
      );
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        {
          kind: 'prep-remove-modifier',
          modifier: { kind: 'declare-desire', sefirah: 'tiferet' },
        },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.next.state.pendingModifiers.declareDesires).toEqual([]);
    });

    it('confirm: clears the staged declare-desire from pendingModifiers', () => {
      const player = makePlayer({
        id: 'p1',
        position: 'netzach',
        stats: {
          unity: 10,
          insight: 10,
          understanding: 10,
          lovingkindness: 10,
          strength: 10,
          harmony: 10,
          passion: 12,
          intellect: 10,
          intuition: 10,
          body: 10,
        },
      });
      const state = makeState(
        {},
        {
          players: [player],
          encounter: { sefirah: 'netzach', seed: 1, retryCount: 0 },
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            declareDesires: ['tiferet'],
          },
        },
      );
      const passOutcome: CheckOutcome = {
        rolled: 18,
        statContribution: 12,
        modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
        total: 30,
        effectiveDC: 15,
        pass: true,
      };
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        { kind: 'prep-confirm', sefirah: 'netzach', outcome: passOutcome },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.next.state.pendingModifiers.declareDesires).toEqual([]);
    });

    it('confirm: writes player.declaredDesire when staged at Netzach (#489)', () => {
      // Design § 3.5: "Once `prep-confirm` fires with this modifier
      // present, the engine writes `activePlayer.declaredDesire =
      // sefirah` on the player record." Permanent for the rest of
      // the run.
      const player = makePlayer({
        id: 'p1',
        position: 'netzach',
        stats: {
          unity: 10,
          insight: 10,
          understanding: 10,
          lovingkindness: 10,
          strength: 10,
          harmony: 10,
          passion: 12,
          intellect: 10,
          intuition: 10,
          body: 10,
        },
      });
      const state = makeState(
        {},
        {
          players: [player],
          encounter: { sefirah: 'netzach', seed: 1, retryCount: 0 },
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            declareDesires: ['tiferet'],
          },
        },
      );
      const passOutcome: CheckOutcome = {
        rolled: 18,
        statContribution: 12,
        modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
        total: 30,
        effectiveDC: 12,
        pass: true,
      };
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        { kind: 'prep-confirm', sefirah: 'netzach', outcome: passOutcome },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const updatedPlayer = result.value.next.state.players.find((p) => p.id === 'p1');
      expect(updatedPlayer?.declaredDesire).toBe('tiferet');
    });

    it('add: rejects declare-desire targeting Malkuth (no encounter, no Spark to want, § 3.5 edge case)', () => {
      // Design § 3.5 edge case: "Player declares Malkuth: blocked at
      // `prep-add-modifier` (Malkuth has no encounter, no Spark to
      // want)." Without this guard, a player stages `declare-desire:
      // 'malkuth'` and the prep-confirm Netzach gate writes a useless
      // permanent `declaredDesire: 'malkuth'` onto their record,
      // burning their one-per-game declaration. Reject at stage time.
      const player = makePlayer({ id: 'p1', position: 'netzach' });
      const state = makeState({}, { players: [player] });
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'declare-desire', sefirah: 'malkuth' },
        },
        RNG,
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason.kind).toBe('invalid-desire-target');
    });

    it('confirm: does NOT overwrite an existing declaredDesire (first declaration locks, § 3.5)', () => {
      // Design § 3.5 edge case: "Player declares twice across the run:
      // blocked. The first declaration locks. Subsequent
      // `declare-desire` modifiers at later Netzach re-encounters are
      // dropped at confirm." The drop is silent; the staged sefirah
      // is still cleared from pendingModifiers (consumption invariant),
      // but the locked declaredDesire is preserved.
      const player = makePlayer({
        id: 'p1',
        position: 'netzach',
        declaredDesire: 'binah',
        stats: {
          unity: 10,
          insight: 10,
          understanding: 10,
          lovingkindness: 10,
          strength: 10,
          harmony: 10,
          passion: 12,
          intellect: 10,
          intuition: 10,
          body: 10,
        },
      });
      const state = makeState(
        {},
        {
          players: [player],
          encounter: { sefirah: 'netzach', seed: 1, retryCount: 0 },
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            declareDesires: ['tiferet'],
          },
        },
      );
      const passOutcome: CheckOutcome = {
        rolled: 18,
        statContribution: 12,
        modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
        total: 30,
        effectiveDC: 12,
        pass: true,
      };
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        { kind: 'prep-confirm', sefirah: 'netzach', outcome: passOutcome },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const updatedPlayer = result.value.next.state.players.find((p) => p.id === 'p1');
      // Original declaration preserved; second staged sefirah dropped.
      expect(updatedPlayer?.declaredDesire).toBe('binah');
      expect(result.value.next.state.pendingModifiers.declareDesires).toEqual([]);
      // Drop is surfaced via `meta.dropped` so the UI can render the
      // "Already declared: Binah" copy.
      expect(result.value.meta?.dropped).toContainEqual({
        kind: 'declare-desire',
        sefirah: 'tiferet',
      });
    });
  });

  describe('dream-guess (Yesod)', () => {
    it('add: stages a dream-guess modifier with the named pillar', () => {
      const player = makePlayer({ id: 'p1', position: 'yesod' });
      const state = makeState({}, { players: [player] });
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'dream-guess', pillar: 'mercy' },
        },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.next.state.pendingModifiers.dreamGuesses).toEqual(['mercy']);
    });

    it('add: rejects a second dream-guess with prep-cap-exceeded (max one per encounter, § 3.6)', () => {
      // Design § 3.6: "Only one dream-guess may be staged per encounter
      // (reducer rejects the second add)." A player can `prep-remove-
      // modifier` and re-stage with a different pillar before confirm,
      // but stacking two simultaneous guesses is rejected.
      const player = makePlayer({ id: 'p1', position: 'yesod' });
      const state = makeState(
        {},
        {
          players: [player],
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            dreamGuesses: ['mercy'],
          },
        },
      );
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        {
          kind: 'prep-add-modifier',
          modifier: { kind: 'dream-guess', pillar: 'severity' },
        },
        RNG,
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason.kind).toBe('prep-cap-exceeded');
      if (result.reason.kind !== 'prep-cap-exceeded') return;
      expect(result.reason.cap).toBe(1);
    });

    it('remove: un-stages by pillar equality', () => {
      const player = makePlayer({ id: 'p1', position: 'yesod' });
      const state = makeState(
        {},
        {
          players: [player],
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            dreamGuesses: ['mercy'],
          },
        },
      );
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        {
          kind: 'prep-remove-modifier',
          modifier: { kind: 'dream-guess', pillar: 'mercy' },
        },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.next.state.pendingModifiers.dreamGuesses).toEqual([]);
    });

    it('confirm: clears the staged dream-guess from pendingModifiers regardless of pass/fail', () => {
      // Per § 2.7 "Consumption note": dream-guess is consumed at
      // prep-confirm whether or not the guess matched.
      const player = makePlayer({
        id: 'p1',
        position: 'yesod',
        stats: {
          unity: 10,
          insight: 10,
          understanding: 10,
          lovingkindness: 10,
          strength: 10,
          harmony: 10,
          passion: 10,
          intellect: 10,
          intuition: 12,
          body: 10,
        },
      });
      const state = makeState(
        {},
        {
          players: [player],
          encounter: { sefirah: 'yesod', seed: 1, retryCount: 0 },
          pendingModifiers: {
            ...EMPTY_PENDING_MODIFIERS,
            dreamGuesses: ['mercy'],
          },
        },
      );
      const failOutcome: CheckOutcome = {
        rolled: 1,
        statContribution: 12,
        modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
        total: 13,
        effectiveDC: 18,
        pass: false,
      };
      const result = turnReducer(
        { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
        { kind: 'prep-confirm', sefirah: 'yesod', outcome: failOutcome },
        RNG,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // Consumed even on fail — § 2.7 differs from card-burn here.
      expect(result.value.next.state.pendingModifiers.dreamGuesses).toEqual([]);
    });
  });
});

describe('turnReducer — Gevurah Sacred Sacrifice (#487)', () => {
  // Design § 3.2: at Gevurah, prep-confirm requires the active player
  // to have staged at least one card-burn — unless their hand is empty
  // (the waiver). "Stage at least one burn to continue."

  const passOutcome: CheckOutcome = {
    rolled: 18,
    statContribution: 10,
    modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
    total: 28,
    effectiveDC: 15,
    pass: true,
  };

  function gevurahStats() {
    return {
      unity: 10,
      insight: 10,
      understanding: 10,
      lovingkindness: 10,
      strength: 10,
      harmony: 10,
      passion: 10,
      intellect: 10,
      intuition: 10,
      body: 10,
    };
  }

  it('rejects prep-confirm at Gevurah with non-empty hand and no staged card-burns', () => {
    // The gate fires: hand has cards, but the player tried to confirm
    // without burning any. They must stage at least one.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [21, 5, 3],
      stats: gevurahStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'gevurah', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS /* no cardBurns */ },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'gevurah', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gevurah-requires-burn');
  });

  it('allows prep-confirm at Gevurah with empty hand (waiver: sacrifice is the staging itself)', () => {
    // Design § 3.2 edge case: "Empty hand: gate waives. The player
    // can still confirm with no burn; they take whatever roll they
    // get." Mostly a no-op practically — Gevurah's DC 15 plus empty
    // hand usually means accepting setback — but the gate must not
    // brick the player.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [],
      stats: gevurahStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'gevurah', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'gevurah', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
  });

  it('allows prep-confirm at Gevurah when a card-burn is staged', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [21, 5, 3],
      stats: gevurahStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'gevurah', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [5] },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'gevurah', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
  });

  it('rejects prep-confirm at Gevurah with only spark-burns staged (design § 3.2: Spark-burn alone does NOT satisfy the gate)', () => {
    // Design § 3.2 edge case: "Spark-burn substitution: a Spark-burn
    // alone does *not* satisfy the gate. The gate is specifically a
    // card sacrifice — Sparks are earned, not held the way a hand is
    // held." Pin this: the gate checks cardBurns specifically, not
    // any-burn. A refactor that accidentally ORs sparkBurns.length into
    // the condition would silently violate the spec.
    const player = makePlayer({
      id: 'p1',
      position: 'gevurah',
      hand: [21, 5, 3],
      sparksHeld: new Set(['hod']),
      stats: gevurahStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'gevurah', seed: 1, retryCount: 0 },
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          sparkBurns: [{ sefirah: 'hod', sourcePlayerId: 'p1' }],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'gevurah', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gevurah-requires-burn');
  });

  it('non-Gevurah Sefirah is not gated (Hod control: empty cardBurns allowed)', () => {
    // The gate is gated on `encounter.sefirah === 'gevurah'`. At any
    // other Sefirah, prep-confirm with no staged burns is the default
    // (you just take the roll with no modifiers).
    const player = makePlayer({
      id: 'p1',
      position: 'hod',
      hand: [21, 5, 3],
      stats: gevurahStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'hod', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'hod', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
  });
});

describe('turnReducer — Chesed Overflow (#486)', () => {
  // Design § 3.3: at prep-confirm in Chesed, each staged `gift-card`
  // transfers the named arcanum from the active player's hand to the
  // recipient's hand. The recipient auto-discards the oldest-by-
  // arcanum-number card if at HAND_CAP (v1 known griefing surface).
  // Shell of Chesed (Hoarding) blocks `gift-card` at prep-add-modifier
  // for the duration of the Shell's one-round window.

  const chesedPassOutcome: CheckOutcome = {
    rolled: 18,
    statContribution: 12,
    modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
    total: 30,
    effectiveDC: 11,
    pass: true,
  };

  function chesedStats() {
    return {
      unity: 10,
      insight: 10,
      understanding: 10,
      lovingkindness: 12,
      strength: 10,
      harmony: 10,
      passion: 10,
      intellect: 10,
      intuition: 10,
      body: 10,
    };
  }

  it('prep-confirm at Chesed transfers a gifted arcanum from active.hand to recipient.hand', () => {
    const active = makePlayer({
      id: 'p1',
      position: 'chesed',
      hand: [5, 7, 11],
      stats: chesedStats(),
    });
    const recipient = makePlayer({
      id: 'p2',
      position: 'tiferet',
      hand: [3, 9],
    });
    const state = makeState(
      {},
      {
        players: [active, recipient],
        activePlayerId: 'p1',
        encounter: { sefirah: 'chesed', seed: 1, retryCount: 0 },
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          giftCards: [{ arcanum: 5, recipientId: 'p2' }],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'chesed', outcome: chesedPassOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const nextActive = result.value.next.state.players.find((p) => p.id === 'p1');
    const nextRecipient = result.value.next.state.players.find((p) => p.id === 'p2');
    expect(nextActive?.hand).toEqual([7, 11]);
    expect(nextRecipient?.hand).toContain(5);
    expect(nextRecipient?.hand.length).toBe(3);
    // Staged giftCards cleared at consume time per § 2.7.
    expect(result.value.next.state.pendingModifiers.giftCards).toEqual([]);
  });

  it('a card given at the Chesed gate is marked as a gift in the recipient hand (#356)', () => {
    const active = makePlayer({
      id: 'p1',
      position: 'chesed',
      hand: [5, 7, 11],
      stats: chesedStats(),
    });
    const recipient = makePlayer({ id: 'p2', position: 'tiferet', hand: [3, 9] });
    const state = makeState(
      {},
      {
        players: [active, recipient],
        activePlayerId: 'p1',
        encounter: { sefirah: 'chesed', seed: 1, retryCount: 0 },
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          giftCards: [{ arcanum: 5, recipientId: 'p2' }],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'chesed', outcome: chesedPassOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const nextRecipient = result.value.next.state.players.find((p) => p.id === 'p2');
    expect(nextRecipient?.giftedCards).toEqual([5]);
  });

  it('prep-confirm at Chesed: hand-cap recipient auto-discards oldest-by-arcanum to receive the gift (v1 corner)', () => {
    // Design § 3.3 v1 corner: "recipient auto-discards the oldest-by-
    // arcanum-number card to make room." Lowest arcanum is "oldest".
    const active = makePlayer({
      id: 'p1',
      position: 'chesed',
      hand: [17, 19, 21],
      stats: chesedStats(),
    });
    const recipient = makePlayer({
      id: 'p2',
      position: 'hod',
      // Five cards = HAND_CAP. Lowest is 2.
      hand: [2, 5, 8, 11, 14],
    });
    const state = makeState(
      {},
      {
        players: [active, recipient],
        activePlayerId: 'p1',
        encounter: { sefirah: 'chesed', seed: 1, retryCount: 0 },
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          giftCards: [{ arcanum: 17, recipientId: 'p2' }],
        },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'chesed', outcome: chesedPassOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const nextRecipient = result.value.next.state.players.find((p) => p.id === 'p2');
    // Recipient discarded arcanum 2 (lowest), received 17.
    expect(nextRecipient?.hand).not.toContain(2);
    expect(nextRecipient?.hand).toContain(17);
    expect(nextRecipient?.hand.length).toBe(5); // still at HAND_CAP
    expect(result.value.next.state.discardPile).toContain(2);
  });

  it('prep-confirm at non-Chesed Sefirah does NOT trigger gift transfer (stale giftCards ignored)', () => {
    // Regression guard for the Sefirah gate on applyChesedGiftTransfers.
    // If state.encounter is at any non-Chesed Sefirah AND giftCards
    // are somehow staged (test fixture, fuzz, future variant), the
    // transfer helper must NOT fire — its hand-cap-auto-discard
    // semantic is Chesed-specific per design § 3.3.
    const active = makePlayer({
      id: 'p1',
      position: 'hod',
      hand: [5, 7, 11],
      stats: chesedStats(),
    });
    const recipient = makePlayer({
      id: 'p2',
      position: 'tiferet',
      hand: [3, 9],
    });
    const state = makeState(
      {},
      {
        players: [active, recipient],
        activePlayerId: 'p1',
        encounter: { sefirah: 'hod', seed: 1, retryCount: 0 },
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          giftCards: [{ arcanum: 5, recipientId: 'p2' }],
        },
      },
    );
    const hodPassOutcome: CheckOutcome = {
      rolled: 18,
      statContribution: 10,
      modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
      total: 28,
      effectiveDC: 12,
      pass: true,
    };
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'hod', outcome: hodPassOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Active retains arcanum 5 — no transfer fired.
    const nextActive = result.value.next.state.players.find((p) => p.id === 'p1');
    const nextRecipient = result.value.next.state.players.find((p) => p.id === 'p2');
    expect(nextActive?.hand).toContain(5);
    expect(nextRecipient?.hand).not.toContain(5);
  });

  it('prep-add-modifier rejects gift-card when Shell of Chesed is active', () => {
    // Design § 3.3 edge case: Shell of Chesed (Hoarding) blocks
    // `gift-card` at prep-add-modifier for the duration of the
    // Shell's one-round window.
    const player = makePlayer({
      id: 'p1',
      position: 'chesed',
      hand: [5, 7, 11],
      stats: chesedStats(),
    });
    const recipient = makePlayer({ id: 'p2', position: 'tiferet' });
    const state = makeState(
      {},
      {
        players: [player, recipient],
        activePlayerId: 'p1',
        shells: { ...EMPTY_SHELL_STATE, chesed: 'active' },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'gift-card', arcanum: 5, recipientId: 'p2' },
      },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('chesed-shell-blocks-gift');
  });

  it('prep-add-modifier accepts gift-card when Shell of Chesed is dormant (control)', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'chesed',
      hand: [5, 7, 11],
      stats: chesedStats(),
    });
    const recipient = makePlayer({ id: 'p2', position: 'tiferet' });
    const state = makeState(
      {},
      {
        players: [player, recipient],
        activePlayerId: 'p1',
        // shells.chesed defaults to 'dormant' via EMPTY_SHELL_STATE.
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'gift-card', arcanum: 5, recipientId: 'p2' },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
  });
});

describe('turnReducer — Binah Sit With Loss (#491)', () => {
  // Design § 3.7: at Binah, ally assists are blocked at
  // prep-add-modifier. "Demeter sits alone. So do you." Spark-burns
  // and card-burns remain allowed (the prohibition is on ally
  // assists specifically, not on the active player's own resources).

  function binahStats() {
    return {
      unity: 10,
      insight: 10,
      understanding: 12,
      lovingkindness: 10,
      strength: 10,
      harmony: 10,
      passion: 10,
      intellect: 10,
      intuition: 10,
      body: 10,
    };
  }

  it('rejects prep-add-modifier assist-request when encounter is at Binah', () => {
    const active = makePlayer({ id: 'p1', position: 'binah', stats: binahStats() });
    const ally = makePlayer({ id: 'p2', position: 'binah' });
    const state = makeState(
      {},
      {
        players: [active, ally],
        activePlayerId: 'p1',
        encounter: { sefirah: 'binah', seed: 1, retryCount: 0 },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'assist-request', allyId: 'p2' },
      },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('binah-no-assists');
  });

  it('allows prep-add-modifier assist-request at non-Binah Sefirot (Hod control)', () => {
    const active = makePlayer({ id: 'p1', position: 'hod', stats: binahStats() });
    const ally = makePlayer({ id: 'p2', position: 'hod' });
    const state = makeState(
      {},
      {
        players: [active, ally],
        activePlayerId: 'p1',
        encounter: { sefirah: 'hod', seed: 1, retryCount: 0 },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'assist-request', allyId: 'p2' },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
  });

  it('allows prep-add-modifier card-burn at Binah (only assists blocked, not own resources)', () => {
    // Design § 3.7 edge case: "Spark-burns *are* allowed (the
    // prohibition is on *ally* assists, not on the active player's
    // own resources)." Same applies to card-burns.
    const active = makePlayer({
      id: 'p1',
      position: 'binah',
      hand: [5, 7, 11],
      stats: binahStats(),
    });
    const state = makeState(
      {},
      {
        players: [active],
        activePlayerId: 'p1',
        encounter: { sefirah: 'binah', seed: 1, retryCount: 0 },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'card-burn', arcanum: 5 },
      },
      RNG,
    );
    expect(result.ok).toBe(true);
  });
});

describe('turnReducer — Chokmah Act Before Thought (#490)', () => {
  // Design § 3.8: on react-retry at Chokmah, the envelope's
  // chokmahPriorAttempts counter increments by max(1,
  // modifierCountAtConfirm) where modifierCount = cardBurns +
  // sparkBurns + assistRequests at the failed prep-confirm. The
  // pendingModifiers persist across react-retry (chassis default),
  // so the count is readable from state.pendingModifiers at the
  // react-retry moment.

  const chokmahFailOutcome: CheckOutcome = {
    rolled: 2,
    statContribution: 5,
    modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
    total: 7,
    effectiveDC: 16,
    pass: false,
  };

  function chokmahReducerStats() {
    return {
      unity: 10,
      insight: 10,
      understanding: 10,
      lovingkindness: 10,
      strength: 10,
      harmony: 10,
      passion: 10,
      intellect: 10,
      intuition: 10,
      body: 10,
    };
  }

  it('react-retry at Chokmah after a 0-modifier-failed attempt: chokmahPriorAttempts += 1 (max-1 floor)', () => {
    const player = makePlayer({
      hand: [21], // #345: react-retry needs something to burn
      id: 'p1',
      position: 'chokmah',
      stats: chokmahReducerStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        encounter: { sefirah: 'chokmah', seed: 1, retryCount: 0, chokmahPriorAttempts: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS },
        lastOutcome: chokmahFailOutcome,
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'react' } },
      { kind: 'react-retry' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.encounter?.chokmahPriorAttempts).toBe(1);
  });

  it('react-retry at Chokmah after a 3-modifier-failed attempt: chokmahPriorAttempts += 3', () => {
    const player = makePlayer({
      hand: [21], // #345: react-retry needs something to burn
      id: 'p1',
      position: 'chokmah',
      stats: chokmahReducerStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        encounter: { sefirah: 'chokmah', seed: 1, retryCount: 0, chokmahPriorAttempts: 0 },
        pendingModifiers: {
          ...EMPTY_PENDING_MODIFIERS,
          cardBurns: [5, 7],
          sparkBurns: [{ sefirah: 'hod', sourcePlayerId: 'p1' }],
        },
        lastOutcome: chokmahFailOutcome,
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'react' } },
      { kind: 'react-retry' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.encounter?.chokmahPriorAttempts).toBe(3);
  });

  it('react-retry at Chokmah accumulates across multiple retries', () => {
    const player = makePlayer({
      hand: [21], // #345: react-retry needs something to burn
      id: 'p1',
      position: 'chokmah',
      stats: chokmahReducerStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        encounter: { sefirah: 'chokmah', seed: 1, retryCount: 1, chokmahPriorAttempts: 2 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [5] },
        lastOutcome: chokmahFailOutcome,
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'react' } },
      { kind: 'react-retry' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.encounter?.chokmahPriorAttempts).toBe(3);
  });

  it('react-retry at non-Chokmah Sefirah does NOT touch chokmahPriorAttempts (Hod control)', () => {
    const player = makePlayer({
      hand: [21], // #345: react-retry needs something to burn
      id: 'p1',
      position: 'hod',
      stats: chokmahReducerStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        encounter: { sefirah: 'hod', seed: 1, retryCount: 0, chokmahPriorAttempts: 5 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [5] },
        lastOutcome: chokmahFailOutcome,
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'react' } },
      { kind: 'react-retry' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Stale field passes through unchanged — Hod retry doesn't touch it.
    expect(result.value.next.state.encounter?.chokmahPriorAttempts).toBe(5);
  });
});

describe('turnReducer — Tiferet required burn (difficulty increase)', () => {
  // Difficulty change: Tiferet (DC 14) requires at least one staged
  // card-burn before prep-confirm, same gate pattern as Gevurah (#487).
  // Empty-hand waiver applies: a player who spent all cards moving to
  // Tiferet must not be hardlocked.

  const passOutcome: CheckOutcome = {
    rolled: 18,
    statContribution: 10,
    modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
    total: 28,
    effectiveDC: 14,
    pass: true,
  };

  function teferetStats() {
    return {
      unity: 10,
      insight: 10,
      understanding: 10,
      lovingkindness: 10,
      strength: 10,
      harmony: 10,
      passion: 10,
      intellect: 10,
      intuition: 10,
      body: 10,
    };
  }

  it('rejects prep-confirm at Tiferet with non-empty hand and no staged card-burns', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'tiferet',
      hand: [10, 5, 3],
      stats: teferetStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'tiferet', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'tiferet', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('tiferet-requires-burn');
  });

  it('allows prep-confirm at Tiferet with empty hand (waiver: no hardlock)', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'tiferet',
      hand: [],
      stats: teferetStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'tiferet', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'tiferet', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
  });

  it('allows prep-confirm at Tiferet when at least one card-burn is staged', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'tiferet',
      hand: [10, 5, 3],
      stats: teferetStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'tiferet', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [5] },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'tiferet', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
  });

  it('Chokmah has no mandatory-burn gate (prep-confirm succeeds with 0 burns)', () => {
    // Chokmah is intentionally excluded: Act-Before-Thought rewards the
    // zero-burn flash for fire signs. A mandatory-burn gate would kill
    // that path. Pin: if someone accidentally adds a chokmah gate, this
    // test catches it.
    const player = makePlayer({
      id: 'p1',
      position: 'chokmah',
      hand: [10, 5, 3],
      stats: teferetStats(),
    });
    const chokmahPassOutcome: CheckOutcome = {
      rolled: 18,
      statContribution: 10,
      modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
      total: 28,
      effectiveDC: 16,
      pass: true,
    };
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'chokmah', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'chokmah', outcome: chokmahPassOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
  });
});

describe('turnReducer — multi-path moves per turn (#298)', () => {
  // #298: a player may move along any number of paths in a single turn.
  // Each no-challenge arrival stays in 'move' phase and sets movedThisTurn.
  // A challenge entry sets movedThisTurn at the moment the player moves
  // (so End Turn stays available after the challenge resolves). On
  // resolution, react-continue and accept-setback return to 'move' instead
  // of 'end'. End Turn from 'move' is permitted when movedThisTurn=true.

  it('no-challenge move → phase stays move, movedThisTurn=true (#298)', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [21],
      clearedSefirot: new Set(['yesod']),
    });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'move', pathNumber: 32 },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.movedThisTurn).toBe(true);
    expect(result.value.next.state.lastAction).toBeUndefined();
  });

  it('two sequential no-challenge moves in one turn (#298)', () => {
    // card 21=The World(path 32 Malkuth↔Yesod), card 19=The Sun(path 30 Yesod↔Hod)
    const player = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [21, 19],
      clearedSefirot: new Set(['yesod', 'hod']),
    });
    const state = makeState({}, { players: [player] });
    const first = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'move', pathNumber: 32 },
      RNG,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.next.state.phase).toBe('move');
    expect(first.value.next.state.players[0]?.position).toBe('yesod');

    const second = turnReducer(first.value.next, { kind: 'move', pathNumber: 30 }, RNG);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.next.state.phase).toBe('move');
    expect(second.value.next.state.players[0]?.position).toBe('hod');
    expect(second.value.next.state.movedThisTurn).toBe(true);
  });

  it('end-turn from move with movedThisTurn=true is allowed (#298)', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'malkuth',
      hand: [21],
      clearedSefirot: new Set(['yesod']),
    });
    const state = makeState({}, { players: [player] });
    const moved = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'move', pathNumber: 32 },
      RNG,
    );
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const ended = turnReducer(moved.value.next, { kind: 'end-turn' }, RNG);
    expect(ended.ok).toBe(true);
    if (!ended.ok) return;
    // Seat rotation clears movedThisTurn.
    expect(ended.value.next.state.movedThisTurn).toBe(false);
  });

  it('challenge entry sets movedThisTurn=true (#298)', () => {
    // Moving into an uncleared Sefirah triggers a challenge. The move has
    // already happened, so movedThisTurn must be true when we enter 'challenge'.
    const player = makePlayer({ id: 'p1', position: 'malkuth', hand: [21] });
    const state = makeState({}, { players: [player] });
    const result = turnReducer(
      { state: { ...state, phase: 'move' } },
      { kind: 'move', pathNumber: 32 },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('challenge');
    expect(result.value.next.state.movedThisTurn).toBe(true);
  });

  it('react-continue → phase returns to move (#298)', () => {
    const player = makePlayer({ id: 'p1', position: 'hod', hand: [] });
    const state = makeState({}, { players: [player], movedThisTurn: true });
    const result = turnReducer(
      {
        state: {
          ...state,
          phase: 'challenge',
          challengeSubPhase: 'react',
          lastOutcome: {
            rolled: 20,
            statContribution: 10,
            modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
            total: 30,
            effectiveDC: 8,
            pass: true,
          },
        },
      },
      { kind: 'react-continue' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.challengeSubPhase).toBeUndefined();
    expect(result.value.next.state.lastAction).toBeUndefined();
  });

  it('accept-setback → phase returns to move (#298)', () => {
    const player = makePlayer({ id: 'p1', position: 'gevurah', hand: [] });
    const state = makeState(
      {},
      {
        players: [player],
        separation: 3,
        shells: { ...EMPTY_SHELL_STATE, malkuth: 'banished' },
        movedThisTurn: true,
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'react' } },
      { kind: 'accept-setback', sefirah: 'gevurah' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.next.state.phase).toBe('move');
    expect(result.value.next.state.challengeSubPhase).toBeUndefined();
    expect(result.value.next.state.lastAction).toBeUndefined();
  });
});

describe('turnReducer — Binah required burn (difficulty increase)', () => {
  // Difficulty change: Binah (DC 16) requires at least one staged
  // card-burn before prep-confirm, same gate pattern as Gevurah (#487).
  // This is orthogonal to the existing binah-no-assists gate:
  // - binah-no-assists fires at prep-add-modifier (earlier in the flow)
  // - binah-requires-burn fires at prep-confirm (later, on confirm attempt)
  // Both must be satisfied independently.

  const passOutcome: CheckOutcome = {
    rolled: 20,
    statContribution: 10,
    modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
    total: 30,
    effectiveDC: 16,
    pass: true,
  };

  function binahStats() {
    return {
      unity: 10,
      insight: 10,
      understanding: 10,
      lovingkindness: 10,
      strength: 10,
      harmony: 10,
      passion: 10,
      intellect: 10,
      intuition: 10,
      body: 10,
    };
  }

  it('rejects prep-confirm at Binah with non-empty hand and no staged card-burns', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'binah',
      hand: [15, 8, 2],
      stats: binahStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'binah', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'binah', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('binah-requires-burn');
  });

  it('allows prep-confirm at Binah with empty hand (waiver: no hardlock)', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'binah',
      hand: [],
      stats: binahStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'binah', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'binah', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
  });

  it('allows prep-confirm at Binah when at least one card-burn is staged', () => {
    const player = makePlayer({
      id: 'p1',
      position: 'binah',
      hand: [15, 8, 2],
      stats: binahStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'binah', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [8] },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'binah', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(true);
  });

  it('binah-requires-burn is orthogonal to binah-no-assists (both gate independently)', () => {
    // binah-no-assists fires at prep-add-modifier; binah-requires-burn
    // fires at prep-confirm. This test verifies that binah-requires-burn
    // fires even when no assist was attempted (the assists gate is not
    // a prerequisite for the burns gate).
    const player = makePlayer({
      id: 'p1',
      position: 'binah',
      hand: [15, 8, 2],
      stats: binahStats(),
    });
    const state = makeState(
      {},
      {
        players: [player],
        encounter: { sefirah: 'binah', seed: 1, retryCount: 0 },
        // No assists staged, no burns staged — both gates apply independently.
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS },
      },
    );
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-confirm', sefirah: 'binah', outcome: passOutcome },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('binah-requires-burn');
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Solo (1-player) action guards — #277
// ──────────────────────────────────────────────────────────────────────────────

describe('solo action guards (#277)', () => {
  const soloHodState = (() => {
    const player = makePlayer({ id: 'p1', position: 'hod', hand: [1, 2, 3] });
    const base = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        encounter: { sefirah: 'hod', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS },
      },
    );
    return { ...base, phase: 'challenge' as TurnPhase, challengeSubPhase: 'prep' as const };
  })();

  it('rejects assist-request with solo-no-allies when players.length === 1', () => {
    const result = turnReducer(
      { state: soloHodState },
      { kind: 'prep-add-modifier', modifier: { kind: 'assist-request', allyId: 'p1' } },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('solo-no-allies');
  });

  it('rejects gift-card with solo-no-gift-recipient when players.length === 1', () => {
    const result = turnReducer(
      { state: soloHodState },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'gift-card', arcanum: 1, recipientId: 'p1' },
      },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('solo-no-gift-recipient');
  });

  it('allows assist-request when players.length >= 2 (control)', () => {
    const active = makePlayer({ id: 'p1', position: 'hod', hand: [1, 2, 3] });
    const ally = makePlayer({ id: 'p2', position: 'hod' });
    const multiState = makeState(
      {},
      {
        players: [active, ally],
        activePlayerId: 'p1',
        encounter: { sefirah: 'hod', seed: 1, retryCount: 0 },
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS },
      },
    );
    const result = turnReducer(
      { state: { ...multiState, phase: 'challenge', challengeSubPhase: 'prep' } },
      { kind: 'prep-add-modifier', modifier: { kind: 'assist-request', allyId: 'p2' } },
      RNG,
    );
    expect(result.ok).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// gift-turn — regular-turn card gifting (#296)
// ─────────────────────────────────────────────────────────────────────────────

describe('turnReducer — gift-turn (#296)', () => {
  function makeGiftState(overrides?: {
    giverHand?: number[];
    recipientHand?: number[];
    shells?: Partial<GameState['shells']>;
    phase?: TurnPhase;
  }) {
    const giver = makePlayer({ id: 'p1', hand: overrides?.giverHand ?? [1, 2, 3] });
    const recipient = makePlayer({ id: 'p2', hand: overrides?.recipientHand ?? [] });
    return makeState(
      {},
      {
        players: [giver, recipient],
        activePlayerId: 'p1',
        phase: overrides?.phase ?? 'move',
        shells: overrides?.shells
          ? { ...EMPTY_SHELL_STATE, ...overrides.shells }
          : EMPTY_SHELL_STATE,
      },
    );
  }

  it('transfers the card from giver to recipient, +1 Illumination', () => {
    const state = makeGiftState({ giverHand: [1, 2, 3], recipientHand: [4, 5] });
    const result = turnReducer(
      { state },
      { kind: 'gift-turn', arcanum: 1, recipientId: 'p2' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.next.state;
    const giver = after.players.find((p) => p.id === 'p1');
    const recv = after.players.find((p) => p.id === 'p2');
    expect(giver?.hand).not.toContain(1);
    expect(recv?.hand).toContain(1);
    expect(after.illumination).toBe(1);
  });

  it('allows multiple gifts per turn, rewarding only the first (#356)', () => {
    const state = makeGiftState({ giverHand: [1, 2, 3], recipientHand: [] });
    const r1 = turnReducer({ state }, { kind: 'gift-turn', arcanum: 1, recipientId: 'p2' }, RNG);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const r2 = turnReducer(
      { state: r1.value.next.state },
      { kind: 'gift-turn', arcanum: 2, recipientId: 'p2' },
      RNG,
    );
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    const recv = r2.value.next.state.players.find((p) => p.id === 'p2');
    expect(recv?.hand).toContain(1);
    expect(recv?.hand).toContain(2);
    // #356: both cards move, only the first gift of the turn is rewarded.
    expect(r2.value.next.state.illumination).toBe(1);
  });

  it('rejects when active player does not have the card', () => {
    const state = makeGiftState({ giverHand: [2, 3] });
    const result = turnReducer(
      { state },
      { kind: 'gift-turn', arcanum: 1, recipientId: 'p2' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gift-card-not-in-hand');
  });

  it('rejects when recipient does not exist', () => {
    const state = makeGiftState({ giverHand: [1, 2] });
    const result = turnReducer(
      { state },
      { kind: 'gift-turn', arcanum: 1, recipientId: 'p99' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gift-invalid-recipient');
  });

  it('rejects when recipient is the active player (self-gift)', () => {
    const state = makeGiftState({ giverHand: [1, 2] });
    const result = turnReducer(
      { state },
      { kind: 'gift-turn', arcanum: 1, recipientId: 'p1' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gift-invalid-recipient');
  });

  it('rejects with gift-recipient-at-cap when recipient hand is at HAND_CAP', () => {
    const atCap = Array.from({ length: HAND_CAP }, (_, i) => i + 10);
    const state = makeGiftState({ giverHand: [1, 2], recipientHand: atCap });
    const result = turnReducer(
      { state },
      { kind: 'gift-turn', arcanum: 1, recipientId: 'p2' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gift-recipient-at-cap');
  });

  it('rejects when Hoarding shell (Shell of Chesed) is active', () => {
    const state = makeGiftState({ shells: { chesed: 'active' } });
    const result = turnReducer(
      { state },
      { kind: 'gift-turn', arcanum: 1, recipientId: 'p2' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gift-hoarding-shell-active');
  });

  it('rejects when phase is not move', () => {
    const state = makeGiftState({ phase: 'challenge' });
    const withChallenge = { ...state, challengeSubPhase: 'prep' as const };
    const result = turnReducer(
      { state: withChallenge },
      { kind: 'gift-turn', arcanum: 1, recipientId: 'p2' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('wrong-phase');
  });

  it('removes exactly one copy when giver holds duplicates (multi-deck games)', () => {
    // In 3–6 player games 2–3 decks are in play; duplicates are possible.
    const state = makeGiftState({ giverHand: [1, 1, 2], recipientHand: [] });
    const result = turnReducer(
      { state },
      { kind: 'gift-turn', arcanum: 1, recipientId: 'p2' },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const giver = result.value.next.state.players.find((p) => p.id === 'p1');
    const recv = result.value.next.state.players.find((p) => p.id === 'p2');
    // Giver retains one copy of arcanum 1.
    expect(giver?.hand).toEqual([1, 2]);
    expect(recv?.hand).toEqual([1]);
    expect(result.value.next.state.illumination).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// #356 — bounds on gift Illumination (`design/mechanics.md` § Gifts):
// only the first gift a player makes in a turn is rewarded, and a card
// received as a gift gives nothing when it is gifted onward.
// ---------------------------------------------------------------------------

describe('turnReducer — gift Illumination is bounded (#356)', () => {
  function makeTable(hands: Record<string, number[]>): GameState {
    const players = Object.entries(hands).map(([id, hand]) => makePlayer({ id, hand }));
    return makeState({}, { players, activePlayerId: 'p1', phase: 'move' });
  }

  function gift(state: GameState, arcanum: number, recipientId: string): GameState {
    const result = turnReducer({ state }, { kind: 'gift-turn', arcanum, recipientId }, RNG);
    if (!result.ok) throw new Error(`gift rejected: ${result.reason.kind}`);
    return result.value.next.state;
  }

  /** End the active player's turn; a gift alone does not unlock End Turn. */
  function pass(state: GameState): GameState {
    const result = turnReducer(
      { state: { ...state, movedThisTurn: true } },
      { kind: 'end-turn' },
      RNG,
    );
    if (!result.ok) throw new Error(`end-turn rejected: ${result.reason.kind}`);
    return result.value.next.state;
  }

  it('a whole hand gifted in one turn yields +1 Illumination', () => {
    let state = makeTable({ p1: [1, 2, 3], p2: [] });
    state = gift(state, 1, 'p2');
    state = gift(state, 2, 'p2');
    state = gift(state, 3, 'p2');
    expect(state.players[1]?.hand).toEqual([1, 2, 3]);
    expect(state.illumination).toBe(1);
  });

  it('the next player’s first gift of their own card is rewarded again', () => {
    let state = makeTable({ p1: [1], p2: [4] });
    state = gift(state, 1, 'p2');
    state = pass(state);
    expect(state.activePlayerId).toBe('p2');
    state = gift(state, 4, 'p1');
    expect(state.illumination).toBe(2);
  });

  it('a card gifted straight back gives no Illumination', () => {
    let state = makeTable({ p1: [1], p2: [] });
    state = gift(state, 1, 'p2');
    state = pass(state);
    state = gift(state, 1, 'p1');
    expect(state.players[0]?.hand).toEqual([1]);
    expect(state.illumination).toBe(1);
  });

  it('two players passing one card back and forth for six turns gain +1 in total', () => {
    let state = makeTable({ p1: [1], p2: [] });
    for (let turn = 0; turn < 6; turn++) {
      const giver = state.activePlayerId;
      state = gift(state, 1, giver === 'p1' ? 'p2' : 'p1');
      state = pass(state);
    }
    expect(state.illumination).toBe(1);
  });

  it('two players passing a three-card hand back and forth for six turns gain +1 in total', () => {
    let state = makeTable({ p1: [1, 2, 3], p2: [] });
    for (let turn = 0; turn < 6; turn++) {
      const giver = state.activePlayerId;
      const recipient = giver === 'p1' ? 'p2' : 'p1';
      for (const arcanum of [1, 2, 3]) state = gift(state, arcanum, recipient);
      state = pass(state);
    }
    expect(state.illumination).toBe(1);
  });

  it('a received card gives nothing when passed on to a third player', () => {
    let state = makeTable({ p1: [1], p2: [], p3: [] });
    state = gift(state, 1, 'p2');
    state = pass(state);
    state = gift(state, 1, 'p3');
    expect(state.players[2]?.hand).toEqual([1]);
    expect(state.illumination).toBe(1);
  });

  it('a regift uses up the turn’s rewarded gift', () => {
    let state = makeTable({ p1: [1], p2: [4] });
    state = gift(state, 1, 'p2');
    state = pass(state);
    state = gift(state, 1, 'p1');
    state = gift(state, 4, 'p1');
    expect(state.illumination).toBe(1);
  });

  it('with two copies in hand the gifted copy goes first; the drawn copy is rewarded on a later turn', () => {
    let state = makeTable({ p1: [1], p2: [1], p3: [] });
    state = gift(state, 1, 'p2');
    state = pass(state);
    state = gift(state, 1, 'p3');
    expect(state.illumination).toBe(1);
    state = pass(pass(pass(state)));
    expect(state.activePlayerId).toBe('p2');
    state = gift(state, 1, 'p1');
    expect(state.illumination).toBe(2);
  });

  it('accepting over the cap follows the same bounds', () => {
    let state = makeTable({ p1: [1, 2], p2: [10, 11, 12, 13, 14] });
    const first = turnReducer(
      { state },
      { kind: 'gift-turn-accept-over-cap', arcanum: 1, recipientId: 'p2', discardArcanum: 10 },
      RNG,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    state = first.value.next.state;
    expect(state.illumination).toBe(1);
    const second = turnReducer(
      { state },
      { kind: 'gift-turn-accept-over-cap', arcanum: 2, recipientId: 'p2', discardArcanum: 11 },
      RNG,
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    state = second.value.next.state;
    expect(state.illumination).toBe(1);
    // The card that came over the cap is marked too: back it goes, for nothing.
    state = pass(state);
    state = gift(state, 1, 'p1');
    expect(state.illumination).toBe(1);
  });
});

describe('turnReducer — gift-turn-accept-over-cap (#296)', () => {
  it('discards one recipient card and transfers the gift, +1 Illumination', () => {
    const atCap = [10, 11, 12, 13, 14]; // HAND_CAP cards
    const giver = makePlayer({ id: 'p1', hand: [1, 2] });
    const recipient = makePlayer({ id: 'p2', hand: atCap });
    const state = makeState(
      {},
      { players: [giver, recipient], activePlayerId: 'p1', phase: 'move' },
    );
    const result = turnReducer(
      { state },
      { kind: 'gift-turn-accept-over-cap', arcanum: 1, recipientId: 'p2', discardArcanum: 10 },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.next.state;
    const giverAfter = after.players.find((p) => p.id === 'p1');
    const recvAfter = after.players.find((p) => p.id === 'p2');
    expect(giverAfter?.hand).not.toContain(1);
    expect(recvAfter?.hand).not.toContain(10);
    expect(recvAfter?.hand).toContain(1);
    expect(after.discardPile).toContain(10);
    expect(after.illumination).toBe(1);
    expect(recvAfter?.hand).toHaveLength(HAND_CAP);
  });

  it('rejects when discardArcanum is not in recipient hand', () => {
    const atCap = [10, 11, 12, 13, 14];
    const giver = makePlayer({ id: 'p1', hand: [1] });
    const recipient = makePlayer({ id: 'p2', hand: atCap });
    const state = makeState(
      {},
      { players: [giver, recipient], activePlayerId: 'p1', phase: 'move' },
    );
    const result = turnReducer(
      { state },
      { kind: 'gift-turn-accept-over-cap', arcanum: 1, recipientId: 'p2', discardArcanum: 99 },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gift-discard-not-in-hand');
  });

  it('rejects when Hoarding shell is active', () => {
    const atCap = [10, 11, 12, 13, 14];
    const giver = makePlayer({ id: 'p1', hand: [1] });
    const recipient = makePlayer({ id: 'p2', hand: atCap });
    const state = makeState(
      {},
      {
        players: [giver, recipient],
        activePlayerId: 'p1',
        phase: 'move',
        shells: { ...EMPTY_SHELL_STATE, chesed: 'active' },
      },
    );
    const result = turnReducer(
      { state },
      { kind: 'gift-turn-accept-over-cap', arcanum: 1, recipientId: 'p2', discardArcanum: 10 },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gift-hoarding-shell-active');
  });

  it('removes exactly one copy from recipient hand when duplicates present', () => {
    // Recipient holds two copies of arcanum 10; discarding arcanum 10 should
    // only remove one copy, not both.
    const atCap = [10, 10, 12, 13, 14]; // two copies of 10, total = HAND_CAP
    const giver = makePlayer({ id: 'p1', hand: [1] });
    const recipient = makePlayer({ id: 'p2', hand: atCap });
    const state = makeState(
      {},
      { players: [giver, recipient], activePlayerId: 'p1', phase: 'move' },
    );
    const result = turnReducer(
      { state },
      { kind: 'gift-turn-accept-over-cap', arcanum: 1, recipientId: 'p2', discardArcanum: 10 },
      RNG,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const recv = result.value.next.state.players.find((p) => p.id === 'p2');
    // One copy of 10 discarded; one copy remains alongside the gifted card 1.
    expect(recv?.hand).toContain(10);
    expect(recv?.hand).toContain(1);
    expect(recv?.hand).toHaveLength(HAND_CAP);
    expect(result.value.next.state.discardPile).toContain(10);
  });
});

describe('turnReducer — refuse-gift-turn (#296)', () => {
  it('+1 Separation, no card movement', () => {
    const giver = makePlayer({ id: 'p1', hand: [1, 2] });
    const recipient = makePlayer({ id: 'p2', hand: [10, 11, 12, 13, 14] });
    const state = makeState(
      {},
      { players: [giver, recipient], activePlayerId: 'p1', phase: 'move', separation: 0 },
    );
    const result = turnReducer({ state }, { kind: 'refuse-gift-turn', recipientId: 'p2' }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.next.state;
    expect(after.separation).toBe(1);
    const giverAfter = after.players.find((p) => p.id === 'p1');
    expect(giverAfter?.hand).toEqual([1, 2]);
    expect(after.illumination).toBe(0);
  });

  it('rejects when phase is not move', () => {
    const giver = makePlayer({ id: 'p1', hand: [1, 2] });
    const recipient = makePlayer({ id: 'p2', hand: [10, 11, 12, 13, 14] });
    const state = makeState(
      {},
      {
        players: [giver, recipient],
        activePlayerId: 'p1',
        phase: 'challenge',
        challengeSubPhase: 'prep',
      },
    );
    const result = turnReducer({ state }, { kind: 'refuse-gift-turn', recipientId: 'p2' }, RNG);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('wrong-phase');
  });
});

describe('partitionPendingBurns (#344)', () => {
  it('splits pending card burns into still-in-hand (this round) and already-consumed (prior attempts)', () => {
    const player = makePlayer({ id: 'p1', hand: [11, 14, 14] });
    const state = makeState(
      {},
      {
        players: [player],
        activePlayerId: 'p1',
        phase: 'challenge',
        challengeSubPhase: 'prep',
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [7, 14, 14, 14] },
      },
    );
    const parts = partitionPendingBurns(state, player);
    expect(parts.cardsToConsume).toEqual([14, 14]);
    expect(parts.cardsConsumed).toEqual([7, 14]);
  });
});

// #345 — design/mechanics.md § Stat checks → On failure: "Burn a card
// for +3 and re-roll". A retry IS a burn-and-re-roll, so the reducer
// refuses a `prep-confirm` on a retried attempt unless at least one
// *new* burn (a card still in hand or a Spark still held) is staged
// on top of what the failed attempt already consumed. Without this a
// player could loop react-retry → prep-confirm until the d20 passes.
describe('turnReducer — #345 retry requires a new burn', () => {
  const FAIL: CheckOutcome = {
    rolled: 1,
    statContribution: 10,
    modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
    total: 11,
    effectiveDC: 25,
    pass: false,
  };

  function failedAtHod(playerOverrides: Parameters<typeof makePlayer>[0]): TurnSnapshot {
    const player = makePlayer({ id: 'p1', position: 'hod', ...playerOverrides });
    return {
      state: {
        ...makeState({}, { players: [player], activePlayerId: 'p1' }),
        phase: 'challenge',
        challengeSubPhase: 'react',
        lastOutcome: FAIL,
        encounter: { sefirah: 'hod', seed: 1, retryCount: 0 },
      },
    };
  }

  it('rejects prep-confirm on a retry when nothing new is staged', () => {
    const retry = turnReducer(failedAtHod({ hand: [3, 7] }), { kind: 'react-retry' }, RNG);
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    expect(retry.value.next.state.encounter?.retryCount).toBe(1);

    const confirm = turnReducer(
      retry.value.next,
      { kind: 'prep-confirm', sefirah: 'hod', outcome: FAIL },
      RNG,
    );
    expect(confirm.ok).toBe(false);
    if (confirm.ok) return;
    expect(confirm.reason.kind).toBe('retry-requires-new-burn');
  });

  it('rejects prep-confirm on a retry when only already-consumed burns are staged', () => {
    // Card 3 was burned on the failed attempt (no longer in hand, still
    // on pendingModifiers). Re-confirming with just that is a free roll.
    const snap = failedAtHod({ hand: [7] });
    const withPrior: TurnSnapshot = {
      state: {
        ...snap.state,
        pendingModifiers: { ...EMPTY_PENDING_MODIFIERS, cardBurns: [3] },
      },
    };
    const retry = turnReducer(withPrior, { kind: 'react-retry' }, RNG);
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;

    const confirm = turnReducer(
      retry.value.next,
      { kind: 'prep-confirm', sefirah: 'hod', outcome: FAIL },
      RNG,
    );
    expect(confirm.ok).toBe(false);
    if (confirm.ok) return;
    expect(confirm.reason.kind).toBe('retry-requires-new-burn');
  });

  it('accepts prep-confirm on a retry once a new card burn is staged', () => {
    const retry = turnReducer(failedAtHod({ hand: [3, 7] }), { kind: 'react-retry' }, RNG);
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    const add = turnReducer(
      retry.value.next,
      { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 3 } },
      RNG,
    );
    expect(add.ok).toBe(true);
    if (!add.ok) return;

    const confirm = turnReducer(
      add.value.next,
      { kind: 'prep-confirm', sefirah: 'hod', outcome: FAIL },
      RNG,
    );
    expect(confirm.ok).toBe(true);
    if (!confirm.ok) return;
    expect(confirm.value.next.state.players[0]?.hand).toEqual([7]);
    expect(confirm.value.next.state.discardPile).toEqual([3]);
  });

  it('accepts prep-confirm on a retry when the new burn is a Spark', () => {
    const retry = turnReducer(
      failedAtHod({ hand: [], sparksHeld: new Set(['chesed']) }),
      { kind: 'react-retry' },
      RNG,
    );
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    const add = turnReducer(
      retry.value.next,
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'spark-burn', sefirah: 'chesed', sourcePlayerId: 'p1' },
      },
      RNG,
    );
    expect(add.ok).toBe(true);
    if (!add.ok) return;

    const confirm = turnReducer(
      add.value.next,
      { kind: 'prep-confirm', sefirah: 'hod', outcome: FAIL },
      RNG,
    );
    expect(confirm.ok).toBe(true);
    if (!confirm.ok) return;
    expect(confirm.value.next.state.players[0]?.sparksHeld.has('chesed')).toBe(false);
  });

  it('does not gate the first attempt (retryCount 0)', () => {
    const player = makePlayer({ id: 'p1', position: 'hod', hand: [3] });
    const snap: TurnSnapshot = {
      state: {
        ...makeState({}, { players: [player], activePlayerId: 'p1' }),
        phase: 'challenge',
        challengeSubPhase: 'prep',
        encounter: { sefirah: 'hod', seed: 1, retryCount: 0 },
      },
    };
    const confirm = turnReducer(snap, { kind: 'prep-confirm', sefirah: 'hod', outcome: FAIL }, RNG);
    expect(confirm.ok).toBe(true);
  });

  it('rejects react-retry when the player has no cards and no Sparks to burn', () => {
    // Accept-setback is react-only (#389), so a retry with nothing to
    // burn would strand the player in prep with no legal confirm.
    const result = turnReducer(failedAtHod({ hand: [] }), { kind: 'react-retry' }, RNG);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('retry-nothing-to-burn');
  });

  it('allows react-retry when the player holds a Spark but no cards', () => {
    const result = turnReducer(
      failedAtHod({ hand: [], sparksHeld: new Set(['chesed']) }),
      { kind: 'react-retry' },
      RNG,
    );
    expect(result.ok).toBe(true);
  });

  // Review finding on PR #368: 3–6 player games shuffle 2–3 decks
  // (`deckCountFor`), so a hand can hold two copies of one arcanum.
  // "Still in hand" then stops meaning "not yet paid": the copy the
  // failed attempt burned looks unpaid because its twin is in hand.
  describe('duplicate arcana in hand', () => {
    function failedAfterBurningOneOfTwoThrees(): TurnSnapshot {
      const start = failedAtHod({ hand: [3, 3, 7] });
      const prep: TurnSnapshot = {
        state: { ...start.state, challengeSubPhase: 'prep', lastOutcome: undefined },
      };
      const add = turnReducer(
        prep,
        { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 3 } },
        RNG,
      );
      if (!add.ok) throw new Error(`setup add failed: ${add.reason.kind}`);
      const confirm = turnReducer(
        add.value.next,
        { kind: 'prep-confirm', sefirah: 'hod', outcome: FAIL },
        RNG,
      );
      if (!confirm.ok) throw new Error(`setup confirm failed: ${confirm.reason.kind}`);
      const retry = turnReducer(confirm.value.next, { kind: 'react-retry' }, RNG);
      if (!retry.ok) throw new Error(`setup retry failed: ${retry.reason.kind}`);
      return retry.value.next;
    }

    function activePlayer(snap: TurnSnapshot): GameState['players'][number] {
      const player = snap.state.players.find((p) => p.id === 'p1');
      if (!player) throw new Error('p1 missing');
      return player;
    }

    it('treats the burned copy as paid even though its twin is still in hand', () => {
      const snap = failedAfterBurningOneOfTwoThrees();
      expect(activePlayer(snap).hand).toEqual([3, 7]);
      const parts = partitionPendingBurns(snap.state, activePlayer(snap));
      expect(parts.cardsConsumed).toEqual([3]);
      expect(parts.cardsToConsume).toEqual([]);
    });

    it('rejects the retry confirm when only the paid copy is staged', () => {
      const snap = failedAfterBurningOneOfTwoThrees();
      const confirm = turnReducer(
        snap,
        { kind: 'prep-confirm', sefirah: 'hod', outcome: FAIL },
        RNG,
      );
      expect(confirm.ok).toBe(false);
      if (confirm.ok) return;
      expect(confirm.reason.kind).toBe('retry-requires-new-burn');
      // The twin was not silently eaten.
      expect(activePlayer(snap).hand).toEqual([3, 7]);
    });

    it('lets the twin be staged as the new burn and credits both', () => {
      const snap = failedAfterBurningOneOfTwoThrees();
      const add = turnReducer(
        snap,
        { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 3 } },
        RNG,
      );
      expect(add.ok).toBe(true);
      if (!add.ok) return;
      const parts = partitionPendingBurns(add.value.next.state, activePlayer(add.value.next));
      expect(parts.cardsConsumed).toEqual([3]);
      expect(parts.cardsToConsume).toEqual([3]);

      const confirm = turnReducer(
        add.value.next,
        { kind: 'prep-confirm', sefirah: 'hod', outcome: FAIL },
        RNG,
      );
      expect(confirm.ok).toBe(true);
      if (!confirm.ok) return;
      expect(activePlayer(confirm.value.next).hand).toEqual([7]);
      expect(confirm.value.next.state.pendingModifiers.cardBurns).toEqual([3, 3]);
    });

    it('rejects staging a third copy when only one unpaid copy is held', () => {
      const snap = failedAfterBurningOneOfTwoThrees();
      const first = turnReducer(
        snap,
        { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 3 } },
        RNG,
      );
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const second = turnReducer(
        first.value.next,
        { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 3 } },
        RNG,
      );
      expect(second.ok).toBe(false);
      if (second.ok) return;
      expect(second.reason.kind).toBe('card-not-in-hand');
    });

    it('unstaging removes the new copy, never the paid one', () => {
      const snap = failedAfterBurningOneOfTwoThrees();
      const add = turnReducer(
        snap,
        { kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: 3 } },
        RNG,
      );
      expect(add.ok).toBe(true);
      if (!add.ok) return;
      const remove = turnReducer(
        add.value.next,
        { kind: 'prep-remove-modifier', modifier: { kind: 'card-burn', arcanum: 3 } },
        RNG,
      );
      expect(remove.ok).toBe(true);
      if (!remove.ok) return;
      expect(remove.value.next.state.pendingModifiers.cardBurns).toEqual([3]);

      // A second remove has only the paid copy left: it must stay, or
      // the cumulative +3 the player already paid for would vanish.
      const again = turnReducer(
        remove.value.next,
        { kind: 'prep-remove-modifier', modifier: { kind: 'card-burn', arcanum: 3 } },
        RNG,
      );
      expect(again.ok).toBe(true);
      if (!again.ok) return;
      expect(again.value.next.state.pendingModifiers.cardBurns).toEqual([3]);
      const parts = partitionPendingBurns(again.value.next.state, activePlayer(again.value.next));
      expect(parts.cardsConsumed).toEqual([3]);
      expect(parts.cardsToConsume).toEqual([]);
    });
  });
});

// ──────────────── Kether-held hands (#376) ────────────────

describe('turnReducer — a Kether-held hand takes no gifts (#376)', () => {
  function heldRecipientState(recipientHand: number[] = []): GameState {
    const giver = makePlayer({ id: 'p1', position: 'tiferet', hand: [1, 2] });
    const held = makePlayer({ id: 'p2', position: 'kether', hand: recipientHand });
    return makeState({}, { players: [giver, held], activePlayerId: 'p1', phase: 'move' });
  }

  it('rejects gift-turn to a held recipient', () => {
    const result = turnReducer(
      { state: heldRecipientState() },
      { kind: 'gift-turn', arcanum: 1, recipientId: 'p2' },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gift-invalid-recipient');
  });

  it('rejects gift-turn-accept-over-cap to a held recipient', () => {
    const result = turnReducer(
      { state: heldRecipientState([10, 11, 12, 13, 14]) },
      { kind: 'gift-turn-accept-over-cap', arcanum: 1, recipientId: 'p2', discardArcanum: 10 },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gift-invalid-recipient');
  });

  it('rejects staging a Chesed gift-card for a held recipient', () => {
    const giver = makePlayer({ id: 'p1', position: 'chesed', hand: [5, 7, 11] });
    const held = makePlayer({ id: 'p2', position: 'kether' });
    const state = makeState({}, { players: [giver, held], activePlayerId: 'p1' });
    const result = turnReducer(
      { state: { ...state, phase: 'challenge', challengeSubPhase: 'prep' } },
      {
        kind: 'prep-add-modifier',
        modifier: { kind: 'gift-card', arcanum: 5, recipientId: 'p2' },
      },
      RNG,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason.kind).toBe('gift-invalid-recipient');
  });
});

describe('turnReducer — stranded on a Kether arrival (#376)', () => {
  it('the state after the arrival is a stranded loss when the frozen hand holds every way out', () => {
    // Hand-built 2-player position. p1 climbs Tiferet → Kether on path
    // 13 (arcanum 2) while holding arcana 18, 20 and 21 — the three
    // paths out of Malkuth, where p2 stands. One deck, so no copies.
    const arriving = makePlayer({ id: 'p1', position: 'tiferet', hand: [2, 18, 20, 21] });
    const climber = makePlayer({ id: 'p2', position: 'malkuth', hand: [5] });
    const state = makeState(
      {},
      { players: [arriving, climber], activePlayerId: 'p1', phase: 'move', deck: [6, 7] },
    );
    expect(checkEndgame(state).status).toBe('ongoing');

    const result = turnReducer({ state }, { kind: 'move', pathNumber: 13 }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.next.state;
    expect(after.players.find((p) => p.id === 'p1')?.position).toBe('kether');
    expect(after.phase).toBe('move');
    expect(checkEndgame(after)).toEqual({ status: 'lost', reason: 'stranded' });
  });

  it('the same arrival is not a loss when the climber can still leave Malkuth', () => {
    const arriving = makePlayer({ id: 'p1', position: 'tiferet', hand: [2, 18, 20] });
    const climber = makePlayer({ id: 'p2', position: 'malkuth', hand: [5] });
    const state = makeState(
      {},
      {
        players: [arriving, climber],
        activePlayerId: 'p1',
        phase: 'move',
        // Every card of the one deck that p1 does not hold.
        deck: Array.from({ length: 22 }, (_, n) => n).filter((n) => ![2, 18, 20, 5].includes(n)),
      },
    );
    const result = turnReducer({ state }, { kind: 'move', pathNumber: 13 }, RNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(checkEndgame(result.value.next.state).status).toBe('ongoing');
  });
});
