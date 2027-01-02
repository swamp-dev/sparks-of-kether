import { describe, expect, it } from 'vitest';
import type { SefirahKey } from '@/data';
import { checkEndgame, resolveFinalThreshold } from '@/engine/endgame';
import { EMPTY_SHELL_STATE } from '@/engine/types';
import type { GameState, PlayerState } from '@/engine/types';
import { adjacentPaths } from '@/engine/movement';
import { seededRng } from '@/engine/rng';
import { applyClientAction } from '@/lib/room-actions';
import { makeFullGame } from '@/test/fixtures';
import { scenario } from '@/test/scenario';

/**
 * Full-game playthrough simulation. Drives a 2-player game from a
 * scripted starting state through a sequence of `applyClientAction`
 * calls (the same dispatcher the multiplayer events route uses) to
 * a deterministic win or loss outcome.
 *
 * The starting state is constructed via `makeFullGame` + targeted
 * overrides — we are not driving the full Sefirot-blessing-and-
 * shuffle sequence here. The point is to exercise the seams between
 * the action dispatcher, the engine reducers, and the win/loss
 * detection. Per-reducer behavior is covered by unit tests in
 * sibling files; this is the integration coverage above them.
 *
 * Both scenarios are deterministic via seeded RNG: the same seed
 * produces the same outcome on every run.
 */

const ALL_CLEARABLE_SEFIROT: readonly SefirahKey[] = [
  'chokmah',
  'binah',
  'chesed',
  'gevurah',
  'tiferet',
  'netzach',
  'hod',
  'yesod',
];

/**
 * Place every player at `position` with a custom hand and treat the
 * 8 clearable Sefirot as already cleared. Used to short-circuit
 * setup for the win-path test — we want to assert on the action
 * dispatcher and win detection, not on whether the team can grind
 * through every challenge in 200ms.
 */
function reset(
  state: GameState,
  patch: {
    position: SefirahKey;
    hand: readonly number[];
  },
): GameState {
  const players: PlayerState[] = state.players.map((p) => ({
    ...p,
    position: patch.position,
    hand: [...patch.hand],
    clearedSefirot: new Set<SefirahKey>(ALL_CLEARABLE_SEFIROT),
  }));
  return { ...state, players };
}

describe('playthrough — win path (2 players)', () => {
  it('drives both players to Kether and passes the Final Threshold', () => {
    // Construct a state where each player needs only one move (path
    // 13: Tiferet ↔ Kether via card 2) to reach Kether. Sefirot
    // already cleared so movement does not enter the challenge phase.
    // Illumination already past margin so the threshold ritual is a
    // pure formality.
    const base = makeFullGame({ playerCount: 2, seed: 11 });
    const initial: GameState = {
      ...reset(base, { position: 'tiferet', hand: [2] }),
      illumination: 9,
      separation: 0,
    };
    const p1 = initial.players[0]!.id;
    const p2 = initial.players[1]!.id;

    const final = scenario(initial).move(p1, 13).endTurn(p1).move(p2, 13).endTurn(p2).run();

    // Both at Kether.
    expect(final.players.every((p) => p.position === 'kether')).toBe(true);

    // Endgame check sees a winning position.
    const endgame = checkEndgame(final);
    expect(endgame.status).toBe('won');

    // Final Threshold ritual succeeds with no extra plays/burns —
    // illumination is already at margin + 4.
    const ritual = resolveFinalThreshold({
      state: final,
      cardPlays: [],
      sparkBurns: [],
    });
    expect(ritual.ok).toBe(true);
    if (!ritual.ok) return;
    expect(ritual.value.status).toBe('won');
    // Illumination and separation are nested under `state` in the
    // ritual success payload.
    expect(ritual.value.state.illumination).toBeGreaterThanOrEqual(
      ritual.value.state.separation + 5,
    );
  });

  it('is deterministic when actions consume RNG (seed-0 default)', () => {
    // The action sequence below calls `scenario.submitChallenge(...)`,
    // which now (post #227 / E2) translates internally into a
    // `prep-confirm` `ClientAction` chain — see
    // `test/scenario.ts:translateSubmitChallenge`. With no explicit
    // `outcome`, the engine rolls a d20 from the scenario's seeded
    // RNG. `scenario.run()` constructs a fresh `seededRng(0)` per
    // call — so the same chain run twice should produce structurally
    // equal states. Without this, the previous version of the test
    // only proved `makeFullGame` is deterministic (already covered
    // by T0).
    const make = (): GameState => {
      const base = makeFullGame({ playerCount: 2, seed: 11 });
      // Place p1 at gevurah (uncleared so the challenge fires) with
      // the default Aries-class strength stat (zodiac dignity already
      // applied at game start: Mars rulership +1).
      const players = base.players.map((p, i) =>
        i === 0 ? { ...p, position: 'gevurah' as const, hand: [...p.hand] } : p,
      );
      // Post-#227 review fix: phase / challengeSubPhase are on
      // GameState now, and the dispatcher reads them directly. Pin
      // phase to 'challenge'/'prep' so the scenario's `prep-confirm`
      // dispatch matches the engine's gate without a `move` event
      // first.
      return {
        ...base,
        players,
        phase: 'challenge',
        challengeSubPhase: 'prep',
      };
    };
    const stateA = make();
    const stateB = make();
    const p1A = stateA.players[0]!.id;
    const p1B = stateB.players[0]!.id;
    expect(p1A).toBe(p1B); // sanity: same id derivation
    const a = scenario(stateA)
      .submitChallenge(p1A, 'gevurah', {
        assistStats: [],
        cardBurns: 0,
        sparkBurns: 0,
        shortcutPenalty: false,
      })
      .run();
    const b = scenario(stateB)
      .submitChallenge(p1B, 'gevurah', {
        assistStats: [],
        cardBurns: 0,
        sparkBurns: 0,
        shortcutPenalty: false,
      })
      .run();
    // The actual proof of RNG determinism: same seed-0 → same roll →
    // same outcome → same final state.
    expect(a.illumination).toBe(b.illumination);
    expect(a.separation).toBe(b.separation);
    expect(a.players[0]!.clearedSefirot.has('gevurah')).toBe(
      b.players[0]!.clearedSefirot.has('gevurah'),
    );
    expect(a.players[0]!.sparksHeld.has('gevurah')).toBe(b.players[0]!.sparksHeld.has('gevurah'));
  });
});

// A failed roll waiting for the player's choice: the only state in
// which `accept-setback` is taken (#347).
const FAILED_REACT = {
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
} as const;

describe('playthrough — loss path (2 players)', () => {
  it('drives separation to 15 via accept-setback', () => {
    // One step from the loss threshold; one accepted setback tips
    // the team over. All shells pre-banished because a real game at
    // sep=14 would have already decided all 4 activation slots.
    const allBanished = Object.fromEntries(
      Object.keys(EMPTY_SHELL_STATE).map((k) => [k, 'banished']),
    ) as typeof EMPTY_SHELL_STATE;
    const base = makeFullGame({ playerCount: 2, seed: 11 });
    const initial: GameState = {
      ...base,
      players: base.players.map((p) => ({ ...p, position: 'gevurah' })),
      separation: 14,
      shells: allBanished,
      ...FAILED_REACT,
    };
    const p1 = initial.players[0]!.id;

    const final = scenario(initial).acceptSetback(p1, 'gevurah').run();

    expect(final.separation).toBe(15);

    const endgame = checkEndgame(final);
    expect(endgame.status).toBe('lost');
    expect(endgame.reason).toBe('separation-overflow');
  });

  it('shortcut setback ticks separation +2 (drives loss faster)', () => {
    // From separation 13, a +2 shortcut setback tips to 15. Same
    // outcome as the previous test but proves the +2 shortcut path
    // is wired through the dispatcher. All shells pre-banished to
    // prevent activation cascade at this artificially high separation.
    const allBanished = Object.fromEntries(
      Object.keys(EMPTY_SHELL_STATE).map((k) => [k, 'banished']),
    ) as typeof EMPTY_SHELL_STATE;
    const base = makeFullGame({ playerCount: 2, seed: 11 });
    const initial: GameState = {
      ...base,
      players: base.players.map((p) => ({ ...p, position: 'tiferet' })),
      separation: 13,
      shells: allBanished,
      ...FAILED_REACT,
    };
    const p1 = initial.players[0]!.id;

    const final = scenario(initial).acceptSetback(p1, 'tiferet', true).run();

    expect(final.separation).toBe(15);
    expect(checkEndgame(final).status).toBe('lost');
  });
});

describe('playthrough — nobody is stranded at Malkuth (#357, 2 players)', () => {
  // One deck holds three Malkuth exits (The Moon 18, Judgement 20,
  // The World 21) for two players. Before #357 a player whose opening
  // hand missed all three could sit at Malkuth for the whole game,
  // forced to Meditate and shed every turn.
  const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);

  it('every player can leave Malkuth on their first turn, for every seed', () => {
    for (const seed of SEEDS) {
      let state = makeFullGame({ playerCount: 2, seed });
      const rng = seededRng(seed);
      // Round one: each player in seat order. A turn that cannot move
      // is passed, so the round always completes; the assertion is
      // that no turn has to be.
      for (const player of state.players) {
        expect(state.activePlayerId, `seed ${seed}`).toBe(player.id);
        const exits = adjacentPaths(state, player.id);
        expect(exits.length, `seed ${seed}, ${player.id} holds no Malkuth exit`).toBeGreaterThan(0);
        const path = exits[0];
        if (path === undefined) return;
        const moved = applyClientAction(
          state,
          { kind: 'move', playerId: player.id, pathNumber: path },
          rng,
        );
        expect(moved.ok, `seed ${seed}, ${player.id} move on path ${path}`).toBe(true);
        if (!moved.ok) return;
        const after = moved.newState.players.find((p) => p.id === player.id);
        expect(after?.position, `seed ${seed}, ${player.id}`).not.toBe('malkuth');
        // Hand the turn on from a copy of the pre-move state: the
        // arrival's challenge is not what this test is about.
        const passed = applyClientAction(state, { kind: 'end-turn', playerId: player.id }, rng);
        expect(passed.ok, `seed ${seed}, ${player.id} pass`).toBe(true);
        if (!passed.ok) return;
        state = passed.newState;
      }
    }
  });

  it('a player who later holds no exit passes the turn without Meditating, and the game goes on', () => {
    // The opening guarantee is spent with the card. A setback, a gift
    // or a discard can leave a player at Malkuth without an exit; the
    // way out is then Meditate and the discard recycle. Passing must
    // never be blocked meanwhile: the other player keeps taking turns.
    const base = makeFullGame({ playerCount: 2, seed: 7 });
    const [p1, p2] = base.players;
    if (!p1 || !p2) throw new Error('expected two players');
    const MALKUTH_EXITS = [18, 20, 21];
    const noExits = (cards: readonly number[]): number[] =>
      cards.filter((card) => !MALKUTH_EXITS.includes(card));
    let state: GameState = {
      ...base,
      players: base.players.map((p) => (p.id === p2.id ? { ...p, hand: [0, 1, 2] } : p)),
      // Bury every exit: p2 cannot draw one for the length of the test.
      deck: noExits(base.deck),
    };
    const rng = seededRng(7);
    const ROUNDS = 6;
    for (let round = 0; round < ROUNDS; round++) {
      for (const id of [p1.id, p2.id]) {
        expect(state.activePlayerId).toBe(id);
        expect(state.meditatedThisTurn).not.toBe(true);
        const result = applyClientAction(state, { kind: 'end-turn', playerId: id }, rng);
        expect(result.ok, `round ${round}, ${id}`).toBe(true);
        if (!result.ok) return;
        state = result.newState;
        // No shed is owed: a passed turn never pushes a hand over the cap.
        expect(state.pendingDiscard?.count ?? 0).toBe(0);
      }
    }
    expect(state.players.find((p) => p.id === p2.id)?.position).toBe('malkuth');
    expect(checkEndgame(state).status).toBe('ongoing');
  });
});
