import { describe, expect, it } from 'vitest';
import { initializeGame } from '@/engine/setup';
import { seededRng } from '@/engine/rng';
import type { GameState } from '@/engine/types';
import { BOT_POLICIES } from './test-helpers/simulation-bot';
import {
  KNOWN_STALLS,
  PLAYER_COUNTS,
  SimulationStallError,
  isKnownStall,
  makePlayerSetups,
  playGame,
  runBatch,
  seedCountFromEnv,
  summarize,
} from './test-helpers/simulation-runner';

/**
 * Headless full-game simulation (#374). A seeded bot plays whole games
 * — `initializeGame` → climb → Final Threshold → win or loss — through
 * the public engine API only (`turnReducer`, the `engine/kether`
 * functions, `checkEndgame`).
 *
 * Hard assertions: no exception, no reducer rejection, every game ends
 * within the turn bound. Balance numbers (win rate, Separation, Shell
 * awakenings) are reported by `pnpm sim`, never asserted here.
 *
 * Seed count: `SIM_SEEDS` (default small, so `pnpm test` stays fast).
 */

const SEED_COUNT = seedCountFromEnv(process.env, 5);
const seeds = Array.from({ length: SEED_COUNT }, (_, i) => i + 1);

describe('simulation — full games end', () => {
  for (const playerCount of PLAYER_COUNTS) {
    for (const policy of BOT_POLICIES) {
      it(`${playerCount} player(s), ${policy}: ${SEED_COUNT} seeded games reach an end state`, () => {
        for (const seed of seeds) {
          if (isKnownStall({ playerCount, policy, seed })) continue;
          const result = playGame({ seed, playerCount, policy });
          expect(['won', 'lost']).toContain(result.status);
        }
      });
    }
  }

  it('starts from the real opening position', () => {
    const rng = seededRng(7);
    const state = initializeGame({ players: makePlayerSetups(3, rng), rng });
    expect(state.players.every((p) => p.position === 'malkuth')).toBe(true);
    expect(state.players.every((p) => p.clearedSefirot.size === 0)).toBe(true);
  });

  it('is deterministic: the same seed plays the same game', () => {
    const a = playGame({ seed: 3, playerCount: 3, policy: 'explorer' });
    const b = playGame({ seed: 3, playerCount: 3, policy: 'explorer' });
    expect(a).toEqual(b);
  });
});

describe('simulation — stall detection', () => {
  /**
   * One player at Malkuth holding a card that opens no path from
   * there, with an empty deck and discard pile: nothing to draw,
   * nowhere to go, and `checkEndgame` stays `ongoing` because a card
   * still exists.
   */
  function stallingState(): GameState {
    const rng = seededRng(1);
    const base = initializeGame({ players: makePlayerSetups(1, rng), rng });
    return {
      ...base,
      deck: [],
      discardPile: [],
      // Arcanum 0 is path 11 (Kether ↔ Chokmah).
      players: base.players.map((p) => ({ ...p, hand: [0] })),
    };
  }

  it('fails a game that neither ends nor progresses, naming the seed', () => {
    const play = (): unknown =>
      playGame({
        seed: 4242,
        playerCount: 1,
        policy: 'greedy',
        initialState: stallingState(),
        maxTurns: 30,
      });
    expect(play).toThrow(SimulationStallError);
    expect(play).toThrow(/seed 4242/);
  });
});

describe('simulation — balance summary', () => {
  it('reports win rate, turns, Separation and Shell awakenings per player count', () => {
    const batch = runBatch({ playerCounts: [2], policies: ['explorer'], seeds: [1, 2, 3] });
    const summary = summarize(batch);
    const cell = summary.cells[0];
    expect(summary.cells).toHaveLength(1);
    expect(cell).toMatchObject({ playerCount: 2, policy: 'explorer' });
    if (cell === undefined) return;
    expect(cell.games + cell.stalledSeeds.length).toBe(3);
    expect(cell.wins + cell.lossCount).toBe(cell.games);
    expect(cell.winRate).toBeGreaterThanOrEqual(0);
    expect(cell.winRate).toBeLessThanOrEqual(1);
    expect(cell.turns.mean).toBeGreaterThan(0);
    expect(cell.separation.mean).toBeGreaterThanOrEqual(0);
    expect(cell.shellAwakenings.mean).toBeGreaterThanOrEqual(0);
    // The summary is plain JSON, so the balance work (#18) can read it.
    expect(JSON.parse(JSON.stringify(summary))).toEqual(summary);
  });
});

/**
 * Seeds that deadlock on `main`: a player waiting at Kether holds, in
 * a frozen hand, every card the climber could leave on. Each is an
 * expected failure until its ticket lands. When the fix lands these go
 * red: delete the entry from `KNOWN_STALLS` then.
 */
describe('simulation — known deadlocks (expected failures)', () => {
  for (const { playerCount, policy, seed, ticket } of KNOWN_STALLS) {
    it.fails(
      `${playerCount} player(s), ${policy}, seed ${seed} ends (deadlocks today — #${ticket})`,
      () => {
        playGame({ seed, playerCount, policy });
      },
    );
  }
});
