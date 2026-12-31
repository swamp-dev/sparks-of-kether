import { sefirot, zodiacSigns } from '@/data';
import type { SefirahKey } from '@/data';
import { checkEndgame } from '@/engine/endgame';
import type { EndgameStatus } from '@/engine/endgame';
import { ketherConfirmClosure, ketherStageSpark, ketherTrialResolve } from '@/engine/kether';
import { seededRng } from '@/engine/rng';
import type { Rng } from '@/engine/rng';
import { initializeGame } from '@/engine/setup';
import type { PlayerSetup } from '@/engine/setup';
import type { GameState, StatSheet } from '@/engine/types';
import { turnReducer } from '@/lib/turn-machine';
import { BOT_POLICIES, chooseAction } from './simulation-bot';
import type { BotAction, BotPolicy } from './simulation-bot';

/**
 * Runner for the headless simulation (#374): plays whole games with
 * the bot in `simulation-bot.ts` and folds the results into a JSON
 * summary. Everything goes through the public engine API —
 * `initializeGame`, `turnReducer`, the `engine/kether` functions and
 * `checkEndgame` — exactly the calls the app makes.
 *
 * A game is a pure function of `(seed, playerCount, policy)`.
 */

export const PLAYER_COUNTS = [1, 2, 3, 4] as const;
export type PlayerCount = (typeof PLAYER_COUNTS)[number];

/**
 * Turn bound. The longest of 16,000 finished games took 280 turns; a
 * game still running at this bound is not progressing.
 */
export const DEFAULT_MAX_TURNS = 600;

/** Bot actions allowed per turn before the game counts as stuck inside one turn. */
const MAX_STEPS_PER_TURN = 200;

export interface SimulationKey {
  readonly playerCount: number;
  readonly policy: BotPolicy;
  readonly seed: number;
}

/**
 * Seeds that deadlock on `main`, with the ticket that fixes each. The
 * suite skips them in its hard assertions and runs them as expected
 * failures instead. Remove an entry when its ticket lands.
 *
 * #376 — a player held at Kether freezes their hand; when it holds
 * every card the climber could leave on, the game spins forever. Found
 * by `pnpm sim` (`stalledSeeds`): 9 of 6,000 two-player games (seeds
 * 1–3000, both policies), none in 2,000 seeds at 1, 3 or 4 players.
 * All nine are listed, so `SIM_SEEDS` up to 3000 stays green.
 */
export const KNOWN_STALLS: readonly (SimulationKey & { readonly ticket: number })[] = [
  ...[218, 775, 1050, 1167, 1244, 1280, 2593].map((seed) => ({
    playerCount: 2,
    policy: 'greedy' as const,
    seed,
    ticket: 376,
  })),
  ...[1473, 1579].map((seed) => ({
    playerCount: 2,
    policy: 'explorer' as const,
    seed,
    ticket: 376,
  })),
];

export function isKnownStall(key: SimulationKey): boolean {
  return KNOWN_STALLS.some(
    (k) => k.playerCount === key.playerCount && k.policy === key.policy && k.seed === key.seed,
  );
}

function describeGame(key: SimulationKey): string {
  return `seed ${key.seed}, ${key.playerCount} player(s), ${key.policy}`;
}

/** The game neither ended nor progressed within the turn bound. */
export class SimulationStallError extends Error {
  readonly key: SimulationKey;
  /** The position the game was stuck in — a starting point for a reducer test. */
  readonly state: GameState;
  constructor(key: SimulationKey, detail: string, state: GameState) {
    super(`simulation stalled (${describeGame(key)}): ${detail}`);
    this.name = 'SimulationStallError';
    this.key = key;
    this.state = state;
  }
}

/** The engine refused an action the bot believed was legal. */
export class SimulationRejectionError extends Error {
  readonly key: SimulationKey;
  constructor(key: SimulationKey, action: BotAction, reason: unknown, turns: number) {
    super(
      `simulation rejected (${describeGame(key)}) at turn ${turns}: ` +
        `${JSON.stringify(action)} → ${JSON.stringify(reason)}`,
    );
    this.name = 'SimulationRejectionError';
    this.key = key;
  }
}

const STAT_KEYS = sefirot.map((s) => s.stat);

/**
 * Seats for a simulated game: 3d6 per stat (the Blessing Ritual's
 * roll) and a distinct zodiac sign each, all drawn from `rng`.
 */
export function makePlayerSetups(playerCount: number, rng: Rng): readonly PlayerSetup[] {
  const signs = zodiacSigns.map((s) => s.key);
  return Array.from({ length: playerCount }, (_, idx) => {
    const [zodiacSign] = signs.splice(rng.int(0, signs.length - 1), 1);
    if (zodiacSign === undefined) {
      throw new Error(`makePlayerSetups: no zodiac sign left for seat ${idx + 1}`);
    }
    const stats = Object.fromEntries(
      STAT_KEYS.map((stat) => [stat, rng.int(1, 6) + rng.int(1, 6) + rng.int(1, 6)]),
    ) as StatSheet;
    return { id: `p${idx + 1}`, name: `Bot ${idx + 1}`, zodiacSign, stats };
  });
}

export interface PlayGameOptions extends SimulationKey {
  /** Start here instead of a fresh `initializeGame` position. */
  readonly initialState?: GameState;
  readonly maxTurns?: number;
}

export interface GameResult extends SimulationKey {
  readonly status: 'won' | 'lost';
  readonly reason?: EndgameStatus['reason'];
  readonly turns: number;
  readonly illumination: number;
  readonly separation: number;
  readonly shellAwakenings: number;
}

type Applied =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly reason: unknown };

function applyAction(state: GameState, action: BotAction, rng: Rng): Applied {
  switch (action.kind) {
    case 'turn': {
      const result = turnReducer({ state }, action.event, rng);
      return result.ok ? { ok: true, state: result.value.next.state } : result;
    }
    case 'kether-trial-resolve': {
      const result = ketherTrialResolve(state, { playerId: action.playerId, rng });
      return result.ok ? { ok: true, state: result.value } : result;
    }
    case 'kether-close-stage-spark': {
      const result = ketherStageSpark(state, action);
      return result.ok ? { ok: true, state: result.value } : result;
    }
    case 'kether-confirm': {
      const result = ketherConfirmClosure(state, { playerId: action.playerId });
      return result.ok ? { ok: true, state: result.value } : result;
    }
  }
}

/** Shells that woke between two states. */
function awakenings(before: GameState, after: GameState): number {
  if (before.shells === after.shells) return 0;
  return (Object.keys(after.shells) as SefirahKey[]).filter(
    (key) => after.shells[key] === 'active' && before.shells[key] !== 'active',
  ).length;
}

/** The seat passed on: an End Turn that rotated, or the auto-rotate on a Kether arrival. */
function turnPassed(before: GameState, after: GameState, action: BotAction): boolean {
  if (action.kind !== 'turn') return false;
  if (action.event.kind === 'end-turn') return (after.pendingDiscard?.count ?? 0) === 0;
  return action.event.kind === 'move' && after.activePlayerId !== before.activePlayerId;
}

/**
 * `applyMove` stamps Kether arrivals with `Date.now()`, and the Final
 * Threshold orders its trial by those stamps — wall-clock time would
 * make that order differ between runs. Swap in a counter for the
 * length of one game.
 */
function withDeterministicClock<T>(play: () => T): T {
  const realNow = Date.now;
  let tick = 0;
  Date.now = () => ++tick;
  try {
    return play();
  } finally {
    Date.now = realNow;
  }
}

/**
 * Play one game to its end. Throws `SimulationStallError` when the
 * game is still running at the turn bound, `SimulationRejectionError`
 * when the engine refuses a bot action, and lets engine exceptions
 * through untouched.
 */
export function playGame(options: PlayGameOptions): GameResult {
  const { seed, playerCount, policy } = options;
  const key: SimulationKey = { seed, playerCount, policy };
  const maxTurns = options.maxTurns ?? DEFAULT_MAX_TURNS;
  const rng = seededRng(seed);

  return withDeterministicClock(() => {
    let state =
      options.initialState ?? initializeGame({ players: makePlayerSetups(playerCount, rng), rng });
    let turns = 0;
    let stepsThisTurn = 0;
    let shellAwakenings = 0;

    for (;;) {
      const endgame = checkEndgame(state);
      if (endgame.status !== 'ongoing') {
        return {
          ...key,
          status: endgame.status,
          ...(endgame.reason !== undefined ? { reason: endgame.reason } : {}),
          turns,
          illumination: state.illumination,
          separation: state.separation,
          shellAwakenings,
        };
      }
      if (turns >= maxTurns) {
        throw new SimulationStallError(key, `no end state after ${turns} turns`, state);
      }
      if (stepsThisTurn >= MAX_STEPS_PER_TURN) {
        throw new SimulationStallError(
          key,
          `turn ${turns + 1} did not finish in ${stepsThisTurn} actions`,
          state,
        );
      }

      const action = chooseAction(state, policy);
      const applied = applyAction(state, action, rng);
      if (!applied.ok) {
        throw new SimulationRejectionError(key, action, applied.reason, turns);
      }
      shellAwakenings += awakenings(state, applied.state);
      if (turnPassed(state, applied.state, action)) {
        turns += 1;
        stepsThisTurn = 0;
      } else {
        stepsThisTurn += 1;
      }
      state = applied.state;
    }
  });
}

export interface BatchOptions {
  readonly playerCounts: readonly number[];
  readonly policies: readonly BotPolicy[];
  readonly seeds: readonly number[];
  readonly maxTurns?: number;
}

export interface Batch {
  readonly seedCount: number;
  readonly maxTurns: number;
  readonly results: readonly GameResult[];
  /** Games that hit the turn bound. Reported, not thrown, so one deadlock doesn't hide the rest. */
  readonly stalls: readonly SimulationKey[];
}

/** Play every `(playerCount, policy, seed)` game. Only stalls are caught. */
export function runBatch(options: BatchOptions): Batch {
  const maxTurns = options.maxTurns ?? DEFAULT_MAX_TURNS;
  const results: GameResult[] = [];
  const stalls: SimulationKey[] = [];
  for (const playerCount of options.playerCounts) {
    for (const policy of options.policies) {
      for (const seed of options.seeds) {
        try {
          results.push(playGame({ seed, playerCount, policy, maxTurns }));
        } catch (error) {
          if (!(error instanceof SimulationStallError)) throw error;
          stalls.push(error.key);
        }
      }
    }
  }
  return { seedCount: options.seeds.length, maxTurns, results, stalls };
}

export interface Spread {
  readonly mean: number;
  readonly min: number;
  readonly max: number;
}

export interface SummaryCell {
  readonly playerCount: number;
  readonly policy: BotPolicy;
  /** Games that reached an end state (stalled games are not counted). */
  readonly games: number;
  readonly wins: number;
  readonly lossCount: number;
  readonly losses: Readonly<Record<string, number>>;
  /** Wins over finished games; 0 when none finished. */
  readonly winRate: number;
  readonly turns: Spread;
  readonly illumination: Spread;
  readonly separation: Spread & {
    /** Final Separation → number of games that ended there. */
    readonly distribution: Readonly<Record<string, number>>;
  };
  /** Shell awakenings per game. */
  readonly shellAwakenings: Spread;
  readonly stalledSeeds: readonly number[];
}

export interface SimulationSummary {
  readonly seedCount: number;
  readonly maxTurns: number;
  readonly cells: readonly SummaryCell[];
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function spread(values: readonly number[]): Spread {
  if (values.length === 0) return { mean: 0, min: 0, max: 0 };
  const sum = values.reduce((a, b) => a + b, 0);
  return { mean: round(sum / values.length), min: Math.min(...values), max: Math.max(...values) };
}

function tally(values: readonly (string | number)[]): Readonly<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[String(value)] = (counts[String(value)] ?? 0) + 1;
  return counts;
}

/** Fold a batch into one cell per `(playerCount, policy)`, in play order. */
export function summarize(batch: Batch): SimulationSummary {
  const cells: SummaryCell[] = [];
  const playerCounts = [...new Set([...batch.results, ...batch.stalls].map((g) => g.playerCount))];
  for (const playerCount of playerCounts.sort((a, b) => a - b)) {
    for (const policy of BOT_POLICIES) {
      const inCell = (g: SimulationKey): boolean =>
        g.playerCount === playerCount && g.policy === policy;
      const games = batch.results.filter(inCell);
      const stalledSeeds = batch.stalls.filter(inCell).map((g) => g.seed);
      if (games.length === 0 && stalledSeeds.length === 0) continue;
      const lost = games.filter((g) => g.status === 'lost');
      const wins = games.length - lost.length;
      const separations = games.map((g) => g.separation);
      cells.push({
        playerCount,
        policy,
        games: games.length,
        wins,
        lossCount: lost.length,
        losses: tally(lost.map((g) => g.reason ?? 'unknown')),
        winRate: games.length === 0 ? 0 : round(wins / games.length),
        turns: spread(games.map((g) => g.turns)),
        illumination: spread(games.map((g) => g.illumination)),
        separation: { ...spread(separations), distribution: tally(separations) },
        shellAwakenings: spread(games.map((g) => g.shellAwakenings)),
        stalledSeeds,
      });
    }
  }
  return { seedCount: batch.seedCount, maxTurns: batch.maxTurns, cells };
}

/** Seeds per `(playerCount, policy)` cell: `SIM_SEEDS`, else `fallback`. */
export function seedCountFromEnv(
  env: Readonly<Record<string, string | undefined>>,
  fallback: number,
): number {
  const raw = env.SIM_SEEDS;
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`SIM_SEEDS must be a positive integer — got "${raw}"`);
  }
  return parsed;
}
