import { describe, expect, it } from 'vitest';
import {
  checkEndgame,
  canReachKether,
  resolveFinalThreshold,
  REQUIRED_ILLUMINATION_MARGIN,
  SEPARATION_LOSS_THRESHOLD,
} from '../endgame';
import { pathByArcanum } from '@/data';
import { makePlayer, makeState } from '@/test/fixtures';
import { acceptSetback } from '../checks';
import { EMPTY_SHELL_STATE } from '../types';
import type { GameState } from '../types';

// ──────────────── checkEndgame ────────────────

describe('checkEndgame — ongoing', () => {
  it('returns ongoing for a fresh game', () => {
    // Fresh deck still has cards; team has not begun — not stranded.
    const result = checkEndgame(makeState({}, { deck: [0, 1, 2] }));
    expect(result.status).toBe('ongoing');
  });

  it('returns ongoing for a mid-game state with separation under threshold and players still ascending', () => {
    // Card 2 = High Priestess = path 13 (Tiferet ↔ Kether).
    const state = makeState({ position: 'tiferet', hand: [2] }, { illumination: 3, separation: 5 });
    expect(checkEndgame(state).status).toBe('ongoing');
  });
});

describe('checkEndgame — loss', () => {
  it('returns lost when separation reaches the threshold', () => {
    const state = makeState({}, { separation: SEPARATION_LOSS_THRESHOLD });
    const result = checkEndgame(state);
    expect(result.status).toBe('lost');
    expect(result.reason).toBe('separation-overflow');
  });

  it('returns lost when separation exceeds the threshold', () => {
    const state = makeState({}, { separation: SEPARATION_LOSS_THRESHOLD + 5 });
    const result = checkEndgame(state);
    expect(result.status).toBe('lost');
  });

  it('returns lost when the team is stranded (no card-path to Kether)', () => {
    // Player at Malkuth, no cards anywhere. Cannot ever reach Kether.
    const state = makeState({ position: 'malkuth', hand: [] }, { deck: [], discardPile: [] });
    const result = checkEndgame(state);
    expect(result.status).toBe('lost');
    expect(result.reason).toBe('stranded');
  });
});

describe('checkEndgame — win', () => {
  it('returns won when all at Kether AND illumination ≥ separation + margin', () => {
    const state = makeState(
      { position: 'kether' },
      {
        illumination: REQUIRED_ILLUMINATION_MARGIN,
        separation: 0,
        deck: [0],
      },
    );
    expect(checkEndgame(state).status).toBe('won');
  });

  it('still ongoing when at Kether but illumination gap not yet met', () => {
    const state = makeState(
      { position: 'kether' },
      {
        illumination: 2,
        separation: 0,
        deck: [0],
      },
    );
    expect(checkEndgame(state).status).toBe('ongoing');
  });

  it('still ongoing when illumination is high but at least one player is below Kether', () => {
    // Arcanum 2 is Tiferet ↔ Kether: the lagger can still arrive (#376).
    const lagger = makePlayer({ id: 'p2', position: 'tiferet', hand: [2] });
    const ahead = makePlayer({ id: 'p1', position: 'kether', hand: [] });
    const state = makeState(
      {},
      {
        players: [ahead, lagger],
        illumination: 20,
        separation: 0,
      },
    );
    expect(checkEndgame(state).status).toBe('ongoing');
  });
});

// ──────────────── canReachKether ────────────────

describe('canReachKether', () => {
  it('returns true for a player already at Kether', () => {
    expect(canReachKether(makeState({ position: 'kether' }), 'kether')).toBe(true);
  });

  it('returns true via a single Kether-card held in hand', () => {
    // Path 13 = Tiferet ↔ Kether, arcanum 2 (High Priestess).
    const state = makeState({ position: 'tiferet', hand: [2] });
    expect(canReachKether(state, 'tiferet')).toBe(true);
  });

  it('returns true via a multi-step traversal using team cards', () => {
    // Player at Malkuth. Cards anywhere on the team:
    //   arcanum 21 (The World) → path 32 → Yesod ↔ Malkuth
    //   arcanum 14 (Temperance) → path 25 → Tiferet ↔ Yesod
    //   arcanum 2 (High Priestess) → path 13 → Kether ↔ Tiferet
    // BFS should find the chain Malkuth → Yesod → Tiferet → Kether.
    const state = makeState({ position: 'malkuth', hand: [21, 14, 2] });
    expect(canReachKether(state, 'malkuth')).toBe(true);
  });

  it("returns true when a needed card is in another player's hand", () => {
    // Cards are pooled across every hand that is not frozen — gifting
    // fills any gap. p2 is still climbing, so their hand counts (#376).
    const p1 = makePlayer({ id: 'p1', position: 'malkuth', hand: [21] });
    const p2 = makePlayer({ id: 'p2', position: 'tiferet', hand: [14, 2] });
    const state = makeState({}, { players: [p1, p2] });
    expect(canReachKether(state, 'malkuth')).toBe(true);
  });

  it('returns true when a needed card is in the deck or discard', () => {
    const state = makeState(
      { position: 'malkuth', hand: [] },
      { deck: [21], discardPile: [14, 2] },
    );
    expect(canReachKether(state, 'malkuth')).toBe(true);
  });

  it('returns false when the team has no cards anywhere', () => {
    const state = makeState({ position: 'malkuth', hand: [] }, { deck: [], discardPile: [] });
    expect(canReachKether(state, 'malkuth')).toBe(false);
  });

  it("returns false when none of Kether's three approach cards are anywhere", () => {
    // Player at Tiferet. Tons of cards, but none of arcana 0/1/2 (Fool/Magician/HP).
    const state = makeState(
      { position: 'tiferet', hand: [3, 4, 5, 6, 7] },
      { deck: [8, 9, 10], discardPile: [11, 12] },
    );
    expect(canReachKether(state, 'tiferet')).toBe(false);
  });
});

// ──────────────── resolveFinalThreshold ────────────────

describe('resolveFinalThreshold', () => {
  it('rejects if any player is not at Kether', () => {
    const p1 = makePlayer({ id: 'p1', position: 'kether', hand: [] });
    const p2 = makePlayer({ id: 'p2', position: 'tiferet', hand: [] });
    const state = makeState({}, { players: [p1, p2], illumination: 10, separation: 0 });
    const result = resolveFinalThreshold({ state, cardPlays: [], sparkBurns: [] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('not-all-at-kether');
  });

  it('rejects when separation has already overflowed (game already lost)', () => {
    // Without this guard, resolveFinalThreshold could declare a win on
    // a state that checkEndgame considers lost (overflow precedes win).
    const state = makeState(
      { position: 'kether' },
      {
        illumination: REQUIRED_ILLUMINATION_MARGIN + SEPARATION_LOSS_THRESHOLD,
        separation: SEPARATION_LOSS_THRESHOLD,
      },
    );
    const result = resolveFinalThreshold({ state, cardPlays: [], sparkBurns: [] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('game-already-lost');
  });

  it('wins when illumination already exceeds margin, no plays or burns needed', () => {
    const state = makeState(
      { position: 'kether' },
      { illumination: REQUIRED_ILLUMINATION_MARGIN + 2, separation: 0 },
    );
    const result = resolveFinalThreshold({ state, cardPlays: [], sparkBurns: [] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe('won');
  });

  it('discards each played card (no path travel at Kether)', () => {
    const state = makeState(
      { position: 'kether', hand: [3, 7] },
      { illumination: REQUIRED_ILLUMINATION_MARGIN, separation: 0 },
    );
    const result = resolveFinalThreshold({
      state,
      cardPlays: [
        { playerId: 'p1', arcanumNumber: 3 },
        { playerId: 'p1', arcanumNumber: 7 },
      ],
      sparkBurns: [],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.state.players[0]?.hand).toEqual([]);
    expect(result.value.state.discardPile).toEqual([3, 7]);
  });

  it('rejects card play when player does not hold the card', () => {
    const state = makeState(
      { position: 'kether', hand: [3] },
      { illumination: REQUIRED_ILLUMINATION_MARGIN, separation: 0 },
    );
    const result = resolveFinalThreshold({
      state,
      cardPlays: [{ playerId: 'p1', arcanumNumber: 99 }],
      sparkBurns: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('card-not-held');
  });

  it('burns sparks 1-for-1 to close the illumination gap (each burn = +1 Illumination)', () => {
    // Need 2 more illumination. Burn 2 sparks.
    const state = makeState(
      {
        position: 'kether',
        sparksHeld: new Set(['yesod', 'hod']),
      },
      { illumination: REQUIRED_ILLUMINATION_MARGIN - 2, separation: 0 },
    );
    const result = resolveFinalThreshold({
      state,
      cardPlays: [],
      sparkBurns: [
        { playerId: 'p1', sefirah: 'yesod' },
        { playerId: 'p1', sefirah: 'hod' },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe('won');
    // Each spark burn is +1 illumination (via the spark-spent event).
    expect(result.value.state.illumination).toBe(REQUIRED_ILLUMINATION_MARGIN);
  });

  it('returns gap-not-closed when sparks run out before illumination matches', () => {
    // Need 3 more illumination but only 1 spark held.
    const state = makeState(
      {
        position: 'kether',
        sparksHeld: new Set(['yesod']),
      },
      { illumination: REQUIRED_ILLUMINATION_MARGIN - 3, separation: 0 },
    );
    const result = resolveFinalThreshold({
      state,
      cardPlays: [],
      sparkBurns: [{ playerId: 'p1', sefirah: 'yesod' }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe('lost');
    expect(result.value.reason).toBe('illumination-gap');
  });

  it('rejects spark burn when player does not hold that spark', () => {
    const state = makeState(
      { position: 'kether', sparksHeld: new Set() },
      { illumination: REQUIRED_ILLUMINATION_MARGIN, separation: 0 },
    );
    const result = resolveFinalThreshold({
      state,
      cardPlays: [],
      sparkBurns: [{ playerId: 'p1', sefirah: 'yesod' }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('spark-not-held');
  });
});

// ──────────────── Kether-held hands (#376) ────────────────
//
// Arcana used below: 0, 1 and 2 are the three paths into Kether (from
// Chokmah, Binah and Tiferet); 13 is Netzach ↔ Tiferet.

describe('canReachKether — Kether-held hands (#376)', () => {
  it('ignores a card that only a Kether-held player holds', () => {
    const held = makePlayer({ id: 'p1', position: 'kether', hand: [2] });
    const climber = makePlayer({ id: 'p2', position: 'tiferet', hand: [] });
    const state = makeState({}, { players: [held, climber], deck: [], discardPile: [5] });
    expect(canReachKether(state, 'tiferet')).toBe(false);
  });

  it('counts the hand of a player who is not held', () => {
    const held = makePlayer({ id: 'p1', position: 'kether', hand: [] });
    const climber = makePlayer({ id: 'p2', position: 'tiferet', hand: [2] });
    const state = makeState({}, { players: [held, climber], deck: [], discardPile: [] });
    expect(canReachKether(state, 'tiferet')).toBe(true);
  });

  it('counts every hand once the ritual has begun: nobody is held then', () => {
    const p1 = makePlayer({ id: 'p1', position: 'kether', hand: [2] });
    const p2 = makePlayer({ id: 'p2', position: 'kether', hand: [] });
    const state = makeState({}, { players: [p1, p2], phase: 'kether', deck: [] });
    expect(canReachKether(state, 'tiferet')).toBe(true);
  });
});

describe('checkEndgame — stranded behind a Kether-held hand (#376)', () => {
  it('is lost when the held player owns the only Kether-path cards', () => {
    const held = makePlayer({ id: 'p1', position: 'kether', hand: [0, 1, 2] });
    const climber = makePlayer({ id: 'p2', position: 'tiferet', hand: [5] });
    const state = makeState({}, { players: [held, climber], deck: [6], discardPile: [7] });
    expect(checkEndgame(state)).toEqual({ status: 'lost', reason: 'stranded' });
  });

  it('is ongoing while a Kether-path card is still in the deck', () => {
    const held = makePlayer({ id: 'p1', position: 'kether', hand: [0, 1] });
    const climber = makePlayer({ id: 'p2', position: 'tiferet', hand: [5] });
    const state = makeState({}, { players: [held, climber], deck: [2] });
    expect(checkEndgame(state).status).toBe('ongoing');
  });

  it('is ongoing while a Kether-path card is in the discard pile', () => {
    const held = makePlayer({ id: 'p1', position: 'kether', hand: [0, 1] });
    const climber = makePlayer({ id: 'p2', position: 'tiferet', hand: [5] });
    const state = makeState({}, { players: [held, climber], deck: [], discardPile: [2] });
    expect(checkEndgame(state).status).toBe('ongoing');
  });

  it('stays ongoing after a setback returns the only card that leads on (#347)', () => {
    // p1 climbed Netzach → Tiferet on Death (13) and failed there. The
    // setback pushes them back to Netzach and returns the card. It is
    // locked for the turn, but it is in the hand, so Kether is still
    // reachable: 13 back to Tiferet, then 2 from the deck.
    const held = makePlayer({ id: 'p2', position: 'kether', hand: [0, 1] });
    const climber = makePlayer({
      id: 'p1',
      position: 'tiferet',
      hand: [],
      lastArrivalPathNumber: pathByArcanum(13).number,
    });
    const before = makeState(
      {},
      { players: [climber, held], activePlayerId: 'p1', deck: [2], discardPile: [13] },
    );
    const after = acceptSetback(before, { playerId: 'p1', sefirah: 'tiferet' });
    expect(after.players[0]?.position).toBe('netzach');
    expect(after.players[0]?.hand).toEqual([13]);
    expect(checkEndgame(after).status).toBe('ongoing');
  });

  it('is lost when one of two climbers can never reach Kether', () => {
    // Card 0 takes p2 up from Chokmah. p3 at Tiferet needs card 2
    // (frozen in the held hand) or a card to another Sefirah (none).
    const held = makePlayer({ id: 'p1', position: 'kether', hand: [2] });
    const canArrive = makePlayer({ id: 'p2', position: 'chokmah', hand: [0] });
    const cannot = makePlayer({ id: 'p3', position: 'tiferet', hand: [] });
    const state = makeState({}, { players: [held, canArrive, cannot], deck: [] });
    expect(canReachKether(state, 'chokmah')).toBe(true);
    expect(checkEndgame(state)).toEqual({ status: 'lost', reason: 'stranded' });
  });

  it('does not treat a temporary Shell block as stranded (Obsession)', () => {
    // Obsession burns cards played on Netzach's paths without moving,
    // but the Shell passes; the cards to climb are still in play.
    const held = makePlayer({ id: 'p1', position: 'kether', hand: [0] });
    const climber = makePlayer({ id: 'p2', position: 'netzach', hand: [13, 2] });
    const state = makeState(
      {},
      { players: [held, climber], deck: [], shells: { ...EMPTY_SHELL_STATE, netzach: 'active' } },
    );
    expect(checkEndgame(state).status).toBe('ongoing');
  });

  it('does not treat a temporary Shell block as stranded (Inertia, one card)', () => {
    const held = makePlayer({ id: 'p1', position: 'kether', hand: [0] });
    const climber = makePlayer({ id: 'p2', position: 'tiferet', hand: [2] });
    const state = makeState(
      {},
      { players: [held, climber], deck: [], shells: { ...EMPTY_SHELL_STATE, malkuth: 'active' } },
    );
    expect(checkEndgame(state).status).toBe('ongoing');
  });

  it('applies the reachability check only when a player is held', () => {
    // Nobody waits at Kether, so no hand is frozen: every card in a
    // real game is still in play, and a sparse fixture stays ongoing.
    const p1 = makePlayer({ id: 'p1', position: 'tiferet', hand: [5] });
    const p2 = makePlayer({ id: 'p2', position: 'malkuth', hand: [6] });
    const state = makeState({}, { players: [p1, p2], deck: [7] });
    expect(checkEndgame(state).status).toBe('ongoing');
  });

  it('keeps separation-overflow ahead of stranded', () => {
    const held = makePlayer({ id: 'p1', position: 'kether', hand: [0, 1, 2] });
    const climber = makePlayer({ id: 'p2', position: 'tiferet', hand: [5] });
    const state = makeState(
      {},
      { players: [held, climber], deck: [6], separation: SEPARATION_LOSS_THRESHOLD },
    );
    expect(checkEndgame(state).reason).toBe('separation-overflow');
  });

  it('stays ongoing during the ritual', () => {
    const p1 = makePlayer({ id: 'p1', position: 'kether', hand: [5] });
    const p2 = makePlayer({ id: 'p2', position: 'kether', hand: [6] });
    const state = makeState({}, { players: [p1, p2], phase: 'kether', deck: [] });
    expect(checkEndgame(state).status).toBe('ongoing');
  });
});
