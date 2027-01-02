import { test, expect } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import { playthrough, setUpHotSeatGame } from './helpers/playthrough';
import type { PlaythroughResult } from './helpers/playthrough';

/**
 * #375 — a complete hot-seat game through the real UI.
 *
 * `play-flow.spec.ts` and `solo-play.spec.ts` stop when the play screen
 * renders; `final-threshold.spec.ts` uses a demo route. This spec plays a
 * whole game on `/play?seed=N`, so the deal is the same every run: setup,
 * the climb, encounters, the Final Threshold.
 *
 * The clicks are not scripted. `helpers/playthrough.ts` reads game facts
 * from the DOM and decides each step, so the spec survives copy and
 * layout changes; it asserts on facts (where players stand, phase, end
 * screen), never on pixels or on a particular roll. A stall fails with
 * the turn number, the phase and a screenshot attached to the report.
 *
 * The game ends on its end screen: the Kether celebration, then the
 * journey summary (#394 — the hold view used to hide both).
 *
 * A Retry that does nothing, or a path the Tree offers and the game
 * refuses, fails the spec. The `playthrough` annotation counts both.
 *
 * `PLAYTHROUGH_SEED=<n>` overrides the seed, to reproduce a bug or to
 * replace a seed that a rules change has broken.
 */

test.skip(
  !process.env['PLAYWRIGHT_BROWSERS_INSTALLED'],
  'Set PLAYWRIGHT_BROWSERS_INSTALLED=1 after `pnpm exec playwright install chromium`',
);

const PLAYER_COUNT = 2;
const seedOverride = Number.parseInt(process.env['PLAYTHROUGH_SEED'] ?? '', 10);
const SEED = Number.isFinite(seedOverride) ? seedOverride : 375;

/** A whole game: far past the default 30 s. Set per test, not in
 * `playwright.config.ts`, so every other spec keeps the tight default.
 * Covers a cold-start setup (up to 120 s) plus the driver's 180 s play
 * budget, so a stall is reported by the driver, not cut off by this. */
const GAME_TIMEOUT_MS = 360_000;

async function play(
  page: Page,
  testInfo: TestInfo,
): Promise<{ result: PlaythroughResult; pageErrors: readonly string[] }> {
  // A render that throws leaves an error overlay, which the driver would
  // read as "the screen changed". No game step may throw.
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await setUpHotSeatGame(page, { seed: SEED, playerCount: PLAYER_COUNT });
  const started = Date.now();
  const result = await playthrough(page, testInfo);
  testInfo.annotations.push({
    type: 'playthrough',
    description:
      `seed ${SEED}: ${result.outcome} on turn ${result.turns}, ` +
      `${Math.round((Date.now() - started) / 1000)} s of play, ` +
      `${result.encounters.length} encounters, ${result.trialsRolled} trials, ` +
      `${result.retryRefusals.length} refused retries` +
      result.retryRefusals.map((r) => ` (${r.player} at ${r.sefirah}, turn ${r.turn})`).join('') +
      `, ${result.refusedMoves.length} refused moves` +
      result.refusedMoves
        .map((m) => ` (${m.player} on path ${m.pathNumber} to ${m.to}, turn ${m.turn})`)
        .join(''),
  });
  expect(pageErrors, 'uncaught errors in the page').toEqual([]);
  // The same array keeps filling: each test checks it again once its own
  // last wait is over.
  return { result, pageErrors };
}

/** The facts of the climb, true of any finished game whatever the rolls. */
function expectACompleteClimb(result: PlaythroughResult): void {
  // Every player climbed from Malkuth to Kether.
  const journeys = Object.values(result.journeys);
  expect(journeys).toHaveLength(PLAYER_COUNT);
  for (const journey of journeys) {
    expect(journey[0]).toBe('malkuth');
    expect(journey[journey.length - 1]).toBe('kether');
  }

  // The climb went through encounters, and at least one was passed.
  expect(result.encounters.length).toBeGreaterThan(0);
  expect(result.encounters.some((e) => e.result === 'pass')).toBe(true);

  // A refused Retry is a button that does nothing, which a won game would hide.
  expect(result.retryRefusals).toEqual([]);
  // Every path the Tree offered could be walked.
  expect(result.refusedMoves).toEqual([]);

  // The Final Threshold ran one trial per player (`initKetherRitual`) and
  // its closure was confirmed.
  expect(result.trialsRolled).toBe(PLAYER_COUNT);
  // The read-out at Confirm closure: Illumination, with the staged Sparks,
  // had reached its target — the game was won on the rules. Seed 375 is
  // chosen for that; a seed that loses here needs replacing.
  expect(Number.isFinite(result.closure?.target)).toBe(true);
  expect(result.closure?.projected).toBeGreaterThanOrEqual(result.closure?.target ?? Infinity);
}

test(`${PLAYER_COUNT} hot-seat players play seed ${SEED} from setup to the Kether end screen`, async ({
  page,
}, testInfo) => {
  test.setTimeout(GAME_TIMEOUT_MS);
  const { result, pageErrors } = await play(page, testInfo);

  expectACompleteClimb(result);

  // The end screen: the celebration, then the journey summary.
  expect(result.outcome).toBe('won');
  expect(result.sawCelebration, 'the Kether celebration was shown').toBe(true);
  await expect(page.locator('[data-journey-summary]')).toHaveAttribute('data-status', 'won');

  // The win is the rule, not a label: Illumination clears Separation by 5.
  expect(result.finalIllumination).toBeGreaterThanOrEqual(result.finalSeparation + 5);
  expect(pageErrors, 'uncaught errors on the end screen').toEqual([]);

  // #427: the summary is not a dead end. "Play again" starts a new
  // game from the first setup screen, with the seed dropped.
  const summary = page.locator('[data-journey-summary]');
  await expect(summary.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  await summary.getByRole('link', { name: 'Play again' }).click();
  await expect(page.getByText('How many seekers?')).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
});
