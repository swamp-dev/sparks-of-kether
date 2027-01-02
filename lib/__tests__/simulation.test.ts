import { describe, expect, it } from 'vitest';
import { initializeGame } from '@/engine/setup';
import { seededRng } from '@/engine/rng';
import type { GameState } from '@/engine/types';
import type { GameResult, SimulationKey } from './test-helpers/simulation-runner';
import { BOT_POLICIES } from './test-helpers/simulation-bot';
import {
  PLAYER_COUNTS,
  SimulationStallError,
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
/**
 * One test plays every seed of its cell, so its timeout grows with the
 * seed count (a 4-player explorer game takes about 15 ms).
 */
const CELL_TIMEOUT_MS = Math.max(15_000, SEED_COUNT * 100);

describe('simulation — full games end', () => {
  for (const playerCount of PLAYER_COUNTS) {
    for (const policy of BOT_POLICIES) {
      it(
        `${playerCount} player(s), ${policy}: ${SEED_COUNT} seeded games reach an end state`,
        () => {
          for (const seed of seeds) {
            const result = playGame({ seed, playerCount, policy });
            expect(['won', 'lost']).toContain(result.status);
          }
        },
        CELL_TIMEOUT_MS,
      );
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
  const game = (
    key: SimulationKey,
    outcome: Pick<GameResult, 'status' | 'reason' | 'turns' | 'separation' | 'shellAwakenings'>,
  ): GameResult => ({ ...key, illumination: 10, ...outcome });

  it('folds games into one cell per player count and policy', () => {
    const p2 = { playerCount: 2, policy: 'explorer' } as const;
    const p3 = { playerCount: 3, policy: 'greedy' } as const;
    const summary = summarize({
      seedCount: 4,
      maxTurns: 600,
      results: [
        game({ ...p2, seed: 1 }, { status: 'won', turns: 40, separation: 2, shellAwakenings: 0 }),
        game({ ...p2, seed: 2 }, { status: 'won', turns: 60, separation: 4, shellAwakenings: 2 }),
        game(
          { ...p2, seed: 3 },
          {
            status: 'lost',
            reason: 'separation-overflow',
            turns: 20,
            separation: 15,
            shellAwakenings: 4,
          },
        ),
        game({ ...p3, seed: 1 }, { status: 'won', turns: 30, separation: 0, shellAwakenings: 0 }),
      ],
      stalls: [{ ...p2, seed: 4 }],
    });

    expect(summary.cells.map((c) => [c.playerCount, c.policy])).toEqual([
      [2, 'explorer'],
      [3, 'greedy'],
    ]);
    expect(summary.cells[0]).toEqual({
      playerCount: 2,
      policy: 'explorer',
      games: 3,
      wins: 2,
      lossCount: 1,
      losses: { 'separation-overflow': 1 },
      winRate: 0.667,
      turns: { mean: 40, min: 20, max: 60 },
      illumination: { mean: 10, min: 10, max: 10 },
      separation: { mean: 7, min: 2, max: 15, distribution: { '2': 1, '4': 1, '15': 1 } },
      shellAwakenings: { mean: 2, min: 0, max: 4 },
      stalledSeeds: [4],
    });
  });

  it('summarizes real games as plain JSON, a cell per player count', () => {
    const batch = runBatch({ playerCounts: PLAYER_COUNTS, policies: ['explorer'], seeds: [1, 2] });
    const summary = summarize(batch);
    expect(summary.cells.map((c) => c.playerCount)).toEqual([...PLAYER_COUNTS]);
    for (const cell of summary.cells) {
      expect(cell.games + cell.stalledSeeds.length).toBe(2);
    }
    // Plain JSON, so the balance work (#18) can read it.
    expect(JSON.parse(JSON.stringify(summary))).toEqual(summary);
  });
});

/**
 * Seeds that deadlocked before #376: a player waiting at Kether holds,
 * in a frozen hand, every card the climber could leave on. The game
 * now ends there as a `stranded` loss. These were all nine stalls in
 * 6,000 two-player games (seeds 1–3000, both policies).
 *
 * #347 changed the rules (every accepted setback pushes the player
 * back, and a non-shortcut setback returns the path card, locked for
 * the turn), so games play out differently: explorer seed 1579 is now
 * won and explorer seed 1498 strands. The list is again every
 * `stranded` game in the same 6,000, with no stall and no rejected
 * action among them, nor in 300 seeds each for one, three and four
 * players.
 *
 * #357 changed the opening deal (every hand holds a Malkuth exit), so
 * the same seeds deal different games. The same sweep now strands
 * four games where it stranded nine, all of them explorer; the list
 * below is again every `stranded` game in it, with no stall.
 */
const FORMER_DEADLOCKS: readonly SimulationKey[] = [1015, 1467, 1935, 2226].map((seed) => ({
  playerCount: 2,
  policy: 'explorer' as const,
  seed,
}));

describe('simulation — former deadlock seeds end as a stranded loss (#376)', () => {
  for (const { playerCount, policy, seed } of FORMER_DEADLOCKS) {
    it(`${playerCount} player(s), ${policy}, seed ${seed}`, () => {
      const result = playGame({ seed, playerCount, policy });
      expect(result.status).toBe('lost');
      expect(result.reason).toBe('stranded');
    });
  }
});
