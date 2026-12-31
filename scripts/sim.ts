/**
 * Headless balance simulation (#374).
 *
 * Usage:
 *   pnpm sim                         # 200 seeds per cell, JSON on stdout
 *   SIM_SEEDS=1000 pnpm sim          # more seeds
 *   pnpm --silent sim > summary.json # only the JSON
 *   pnpm sim --out /tmp/summary.json # write the JSON to a file instead
 *
 * A seeded bot plays whole games for 1–4 players under two policies
 * ("explorer", "greedy") through the public engine API. The summary
 * holds, per player count and policy: win rate, turns, Illumination,
 * the Separation distribution, Shell awakenings per game, and the
 * seeds that deadlocked (`stalledSeeds`).
 *
 * The same games run in `pnpm test` with a handful of seeds
 * (`lib/__tests__/simulation.test.ts`); this script is the wide sweep
 * the balance work (#18) reads. It writes nothing unless `--out` is
 * given, so it never dirties the tracked tree.
 */
import { writeFileSync } from 'node:fs';
import { BOT_POLICIES } from '../lib/__tests__/test-helpers/simulation-bot';
import {
  PLAYER_COUNTS,
  runBatch,
  seedCountFromEnv,
  summarize,
} from '../lib/__tests__/test-helpers/simulation-runner';

const DEFAULT_SEEDS = 200;

function outPathFromArgs(args: readonly string[]): string | undefined {
  const flag = args.indexOf('--out');
  if (flag === -1) return undefined;
  const path = args[flag + 1];
  if (path === undefined || path.startsWith('--')) {
    throw new Error('--out needs a file path');
  }
  return path;
}

function main(): void {
  const outPath = outPathFromArgs(process.argv.slice(2));
  const seedCount = seedCountFromEnv(process.env, DEFAULT_SEEDS);
  const seeds = Array.from({ length: seedCount }, (_, i) => i + 1);
  const batch = runBatch({ playerCounts: PLAYER_COUNTS, policies: BOT_POLICIES, seeds });
  const json = `${JSON.stringify(summarize(batch), null, 2)}\n`;
  if (outPath === undefined) {
    process.stdout.write(json);
    return;
  }
  writeFileSync(outPath, json);
  process.stderr.write(`simulation summary written to ${outPath}\n`);
}

main();
