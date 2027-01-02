import { expect } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import { paths, sefirot } from '@/data';
import type { SefirahKey } from '@/data';

/**
 * Driver for a complete hot-seat game through the real `/play` UI (#375).
 *
 * It plays the way a person does: it looks at the screen, decides one
 * step, clicks, and looks again. Nothing here is a scripted click list —
 * `readView` turns the DOM into game facts (whose turn, where they stand,
 * what they hold, which encounter step is open) and `playthrough` picks
 * the next click from those facts. In the game itself the selectors are
 * `data-*` hooks and the Tree's own data (`@/data`), so copy and layout
 * can change freely. Two things do read copy: setup finds its buttons by
 * name (Confirm, Roll 3d6, Next, Continue, Begin), and `positionOf`
 * reads a token's "<name> at <Sefirah>" label — change those and this
 * file changes with them.
 *
 * Policy, kept deliberately small (it mirrors the `greedy` bot of the
 * headless simulation, `lib/__tests__/test-helpers/simulation-bot.ts`):
 *   - Move: play held cards that bring the active player closer to
 *     Kether, as many as the turn allows; then Meditate once and, if
 *     that draws no further step, end the turn. A player with
 *     no way forward for two turns takes a sideways step to change hands.
 *   - Encounter: stage the burn a Sefirah or a retry demands, give a card
 *     at Chesed, take every ally's assist, pay for one retry after a
 *     failed roll, then accept the setback.
 *   - Final Threshold: roll each trial, spend Sparks until the gap is
 *     closed, confirm.
 *
 * The driver never asserts on a roll: seeded outcomes depend on the RNG
 * draw order inside `EncounterScreen`. It records what happened and the
 * spec asserts on the facts.
 */

const ENGLISH_NAME_TO_KEY = new Map<string, SefirahKey>(sefirot.map((s) => [s.englishName, s.key]));

/** Steps to Kether from every Sefirah, over all 22 paths. */
const STEPS_TO_KETHER: ReadonlyMap<SefirahKey, number> = (() => {
  const dist = new Map<SefirahKey, number>([['kether', 0]]);
  const queue: SefirahKey[] = ['kether'];
  for (let node = queue.shift(); node !== undefined; node = queue.shift()) {
    const here = dist.get(node) ?? 0;
    for (const path of paths) {
      const next = path.from === node ? path.to : path.to === node ? path.from : undefined;
      if (next === undefined || dist.has(next)) continue;
      dist.set(next, here + 1);
      queue.push(next);
    }
  }
  return dist;
})();

/** Chesed's gift-recipient buttons: the fieldset's buttons that are neither an action nor a card. */
const GIFT_RECIPIENT_BUTTON = 'button:not([data-action]):not([data-card-slot])';
/** Retries the driver pays for after a failed roll, per encounter. */
const MAX_RETRIES = 1;
/** A game that needs more turns than this is a stall, not a slow game. */
const MAX_TURNS = 150;
/** Play time after which the game is a stall. Under the spec's own timeout, so the stall report gets written. */
const PLAY_BUDGET_MS = 180_000;
/** How long one click may take to change what is on screen. */
const STEP_TIMEOUT_MS = 15_000;
/** Turns without a move before a player takes a sideways step. */
const STUCK_TURNS_BEFORE_SIDESTEP = 2;

type Screen =
  | 'turn-banner'
  | 'kether-arrival'
  | 'celebration'
  | 'summary'
  | 'lost'
  | 'threshold'
  | 'encounter'
  | 'play'
  | 'unknown';

interface PlayerToken {
  readonly id: string;
  /** The Tree's own label: "<name> at <Sefirah english name>". */
  readonly label: string;
}

interface EncounterView {
  readonly sefirah: string;
  readonly subPhase: string;
  readonly requiresBurn: boolean;
  readonly retryRequiresBurn: boolean;
  readonly isRetry: boolean;
  readonly stagedCardBurns: number;
  readonly stagedSparkBurns: number;
  readonly canAddCardBurn: boolean;
  readonly canAddSparkBurn: boolean;
  readonly pickerOpen: boolean;
  readonly pickerCards: readonly number[];
  readonly pickerSelected: boolean;
  readonly canStartGift: boolean;
  readonly giftCards: readonly number[];
  readonly giftRecipients: number;
  readonly giftsStaged: number;
  readonly uncheckedAllies: readonly string[];
  readonly result: string;
  readonly canRetry: boolean;
}

interface ThresholdView {
  readonly subPhase: string;
  readonly activeSeat: string;
  readonly trialLogCount: number;
  readonly canResolveTrial: boolean;
  readonly gapOpen: boolean;
  /** Illumination with the staged Sparks counted, and what it must reach. */
  readonly projected: string;
  readonly target: string;
  readonly stageableSparks: number;
  readonly stagedSparks: number;
  readonly confirmEnabled: boolean;
}

/** Everything the driver knows, read from the DOM in one pass. */
interface View {
  readonly screen: Screen;
  readonly phase: string;
  readonly activePlayer: string;
  readonly tokens: readonly PlayerToken[];
  readonly hand: readonly number[];
  readonly adjacentPaths: readonly number[];
  readonly cleared: readonly string[];
  readonly illumination: string;
  readonly separation: string;
  readonly canMeditate: boolean;
  readonly meditateDialogOpen: boolean;
  readonly canEndTurn: boolean;
  readonly discardPending: boolean;
  readonly encounter: EncounterView | null;
  readonly threshold: ThresholdView | null;
  readonly celebrationStage: string;
  readonly summaryStatus: string;
  readonly summaryIllumination: string;
  readonly summarySeparation: string;
}

async function readView(page: Page): Promise<View> {
  return page.evaluate((giftRecipientSelector): View => {
    const one = (sel: string, root: ParentNode = document): Element | null =>
      root.querySelector(sel);
    const all = (sel: string, root: ParentNode = document): Element[] =>
      Array.from(root.querySelectorAll(sel));
    const attr = (el: Element | null, name: string): string => el?.getAttribute(name) ?? '';
    const enabled = (el: Element | null): boolean =>
      el !== null && !(el as HTMLButtonElement).disabled;
    const arcana = (els: Element[]): number[] => els.map((el) => Number(attr(el, 'data-arcanum')));

    const play = one('main[data-play-screen]');
    const encounterEl = one('[data-encounter-screen]');
    const thresholdEl = one('[data-final-threshold-screen]');
    const celebration = one('[data-kether-celebration]');
    const summary = one('[data-journey-summary]');

    let screen: Screen = 'unknown';
    if (one('[data-kether-arrival]')) screen = 'kether-arrival';
    else if (one('[data-testid="turn-banner"]')) screen = 'turn-banner';
    else if (summary) screen = 'summary';
    else if (celebration) screen = 'celebration';
    else if (thresholdEl) screen = 'threshold';
    else if (one('[data-play-screen][data-status="lost"]')) screen = 'lost';
    else if (encounterEl) screen = 'encounter';
    else if (play) screen = 'play';

    let encounter: EncounterView | null = null;
    if (encounterEl) {
      const stepperValue = (kind: string): number =>
        Number(one(`[data-stepper-value="${kind}"]`, encounterEl)?.textContent ?? '0');
      const increase = (kind: string): Element | null =>
        all(`[data-stepper="${kind}"] button`, encounterEl)[1] ?? null;
      const picker = one('[data-burn-discard-picker]', encounterEl);
      const gift = one('[data-modifier="gift-card"]', encounterEl);
      encounter = {
        sefirah: attr(encounterEl, 'data-sefirah'),
        subPhase: attr(encounterEl, 'data-encounter-sub-phase'),
        requiresBurn: one('[data-requires-burn]', encounterEl) !== null,
        retryRequiresBurn: one('[data-retry-requires-burn]', encounterEl) !== null,
        isRetry: one('[data-cumulative-burns]', encounterEl) !== null,
        stagedCardBurns: stepperValue('cardBurns'),
        stagedSparkBurns: stepperValue('sparkBurns'),
        canAddCardBurn: enabled(increase('cardBurns')),
        canAddSparkBurn: enabled(increase('sparkBurns')),
        pickerOpen: picker !== null,
        pickerCards: picker ? arcana(all('[data-card-slot][data-arcanum]', picker)) : [],
        pickerSelected: one('[data-action="confirm-burn-discard"]', encounterEl) !== null,
        canStartGift: one('[data-action="add-gift"]', encounterEl) !== null,
        giftCards: gift ? arcana(all('[data-card-slot][data-arcanum]', gift)) : [],
        giftRecipients: gift ? all(giftRecipientSelector, gift).length : 0,
        giftsStaged: one('[data-dc-preview]', encounterEl) !== null ? 1 : 0,
        uncheckedAllies: all('[data-ally]', encounterEl)
          .filter((el) => !(one('input', el) as HTMLInputElement | null)?.checked)
          .map((el) => attr(el, 'data-ally')),
        result: attr(
          one('[data-encounter-react] [role="status"][data-result]', encounterEl),
          'data-result',
        ),
        canRetry: one('[data-fail-choice="retry"]', encounterEl) !== null,
      };
    }

    let threshold: ThresholdView | null = null;
    if (thresholdEl) {
      threshold = {
        subPhase: attr(thresholdEl, 'data-sub-phase'),
        activeSeat: attr(one('[data-trial-active="true"]', thresholdEl), 'data-trial-seat'),
        trialLogCount: all('[data-log-entry]', thresholdEl).length,
        canResolveTrial: one('[data-action="kether-trial-resolve"]', thresholdEl) !== null,
        gapOpen: one('[data-closure-gap-status="open"]', thresholdEl) !== null,
        projected: one('[data-closure-projected]', thresholdEl)?.textContent ?? '',
        target: one('[data-closure-target]', thresholdEl)?.textContent ?? '',
        stageableSparks: all('[data-action="kether-close-stage-spark"]', thresholdEl).filter(
          enabled,
        ).length,
        stagedSparks: all('[data-closure-panel] [data-spark-staged="true"]', thresholdEl).length,
        confirmEnabled: enabled(one('[data-action="threshold-confirm"]', thresholdEl)),
      };
    }

    // The play surface's own Hand: the first one under <main>. Encounter
    // pickers render further Hands inside the dialog, read above.
    const hand = play ? one('[data-hand]', play) : null;
    return {
      screen,
      phase: attr(play, 'data-phase'),
      activePlayer: attr(play, 'data-active-player'),
      tokens: all('[data-layer="players"] [data-player]').map((el) => ({
        id: attr(el, 'data-player'),
        label: attr(el, 'aria-label'),
      })),
      hand: hand ? arcana(all('[data-card-slot][data-arcanum]', hand)) : [],
      adjacentPaths: all('[data-path][data-valid="true"]').map((el) =>
        Number(attr(el, 'data-path')),
      ),
      cleared: all('[data-layer="nodes"] [data-sefirah][data-cleared="true"]').map((el) =>
        attr(el, 'data-sefirah'),
      ),
      illumination: one('[data-meter-readout="illumination"]')?.textContent ?? '',
      separation: one('[data-meter-readout="separation"]')?.textContent ?? '',
      canMeditate: enabled(one('[data-action="meditate"]')),
      meditateDialogOpen: one('[data-meditate-confirm]') !== null,
      canEndTurn: enabled(one('[data-action="end-turn"]')),
      discardPending: one('[data-discard-status]') !== null,
      encounter,
      threshold,
      celebrationStage: attr(celebration, 'data-stage'),
      summaryStatus: attr(summary, 'data-status'),
      summaryIllumination: one('[data-final-illumination]')?.textContent ?? '',
      summarySeparation: one('[data-final-separation]')?.textContent ?? '',
    };
  }, GIFT_RECIPIENT_BUTTON);
}

/** The Sefirah a player's token stands on, from the Tree's label. */
function positionOf(view: View, playerId: string): SefirahKey | undefined {
  const label = view.tokens.find((t) => t.id === playerId)?.label ?? '';
  const at = label.lastIndexOf(' at ');
  if (at < 0) return undefined;
  const rest = label.slice(at + 4);
  for (const [name, key] of ENGLISH_NAME_TO_KEY) {
    if (rest === name || rest.startsWith(`${name} `)) return key;
  }
  return undefined;
}

interface MoveOption {
  readonly pathNumber: number;
  readonly arcanum: number;
  readonly to: SefirahKey;
  /** Steps saved toward Kether: positive is closer, 0 sideways, negative away. */
  readonly gain: number;
}

/** Moves the active player holds the card for, best first. */
function moveOptions(
  view: View,
  position: SefirahKey,
  blocked: ReadonlySet<number>,
): readonly MoveOption[] {
  const here = STEPS_TO_KETHER.get(position) ?? Infinity;
  const options: MoveOption[] = [];
  for (const path of paths) {
    if (path.from !== position && path.to !== position) continue;
    if (!view.adjacentPaths.includes(path.number) || blocked.has(path.number)) continue;
    if (!view.hand.includes(path.arcanumNumber)) continue;
    const to = path.from === position ? path.to : path.from;
    const gain = here - (STEPS_TO_KETHER.get(to) ?? Infinity);
    options.push({ pathNumber: path.number, arcanum: path.arcanumNumber, to, gain });
  }
  return options.sort((a, b) => b.gain - a.gain || a.pathNumber - b.pathNumber);
}

/** The card the player can best spare: one that opens no step toward Kether. */
function spareCard(cards: readonly number[], position: SefirahKey | undefined): number {
  const here = position === undefined ? Infinity : (STEPS_TO_KETHER.get(position) ?? Infinity);
  const useful = new Set(
    paths
      .filter((p) => {
        if (position === undefined || (p.from !== position && p.to !== position)) return false;
        const to = p.from === position ? p.to : p.from;
        return (STEPS_TO_KETHER.get(to) ?? Infinity) < here;
      })
      .map((p) => p.arcanumNumber),
  );
  const spare = cards.find((card) => !useful.has(card)) ?? cards[0];
  if (spare === undefined) throw new Error('spareCard: no card to pick from');
  return spare;
}

export interface EncounterRecord {
  readonly turn: number;
  readonly player: string;
  readonly sefirah: string;
  readonly result: 'pass' | 'fail';
  readonly retries: number;
}

/** A Retry button that did nothing when clicked. */
export interface RetryRefusal {
  readonly turn: number;
  readonly player: string;
  readonly sefirah: string;
}

/** A move the Tree offered and the game then refused: nothing on screen changed. */
export interface RefusedMove {
  readonly turn: number;
  readonly player: string;
  readonly pathNumber: number;
  readonly to: SefirahKey;
}

export interface PlaythroughResult {
  readonly outcome: 'won' | 'lost';
  readonly turns: number;
  /** Sefirot each player stood on, in order, starting at Malkuth. */
  readonly journeys: Readonly<Record<string, readonly SefirahKey[]>>;
  readonly encounters: readonly EncounterRecord[];
  readonly retryRefusals: readonly RetryRefusal[];
  readonly refusedMoves: readonly RefusedMove[];
  readonly trialsRolled: number;
  /** The closure read-out at the moment Confirm closure was clicked. */
  readonly closure: { readonly projected: number; readonly target: number } | null;
  readonly sawCelebration: boolean;
  readonly finalIllumination: number;
  readonly finalSeparation: number;
}

/**
 * Walk the setup pipeline: seeded `/play`, player count, then a sign and
 * the ten-step blessing ritual per player, then Begin. Each player takes
 * the sign the picker opens on (the first one still free).
 */
export async function setUpHotSeatGame(
  page: Page,
  options: { readonly seed: number; readonly playerCount: number },
): Promise<void> {
  // No click or wait in a healthy game takes this long; without it a
  // missing button would sit until the whole-test timeout.
  page.setDefaultTimeout(STEP_TIMEOUT_MS);
  // The encounter dialogue and the d20 spin honour reduced motion: the
  // game plays the same, the spec just doesn't wait for typewriter text.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // The dev server compiles /play on first request: allow for a cold start.
  await page.goto(`/play?seed=${options.seed}`, { timeout: 120_000 });
  await page
    .getByRole('group', { name: 'Number of players' })
    .getByRole('button', { name: new RegExp(`^${options.playerCount} players?$`) })
    .click();

  for (let player = 1; player <= options.playerCount; player++) {
    await expect(page.locator('[data-zodiac-sign-picker]')).toBeVisible();
    await page.getByRole('button', { name: /^Confirm / }).click();

    const ritual = page.locator('[data-blessing-ritual]');
    await expect(ritual).toBeVisible();
    const roll = page.getByRole('button', { name: /Roll 3d6/i });
    const next = page.getByRole('button', { name: /^Next$/i });
    const done = page.getByRole('button', { name: /^Continue$/ });
    // Ten Sefirot bless the player; the summary's Continue ends the ritual.
    for (let click = 0; click < 40; click++) {
      const button = roll.or(next).or(done).first();
      await button.waitFor({ state: 'visible' });
      if (await done.isVisible()) break;
      await button.click();
    }
    await done.click();
  }

  await page.getByRole('button', { name: /^Begin$/ }).click();
  await expect(page.locator('main[data-play-screen]')).toHaveAttribute('data-phase', 'move');
}

class Stall extends Error {}

function firstLine(error: unknown): string {
  return error instanceof Error ? (error.message.split('\n')[0] ?? '') : String(error);
}

/**
 * Play from the first turn to an end screen. Throws — with the turn,
 * the phase and a screenshot attached to the report — when a click
 * changes nothing or the game outlasts `MAX_TURNS`.
 */
export async function playthrough(page: Page, testInfo: TestInfo): Promise<PlaythroughResult> {
  let turn = 1;
  let turnOwner = '';
  let turnOver = false;
  let movedThisTurn = false;
  const blocked = new Set<number>();
  const stuckTurns = new Map<string, number>();
  const journeys: Record<string, SefirahKey[]> = {};
  const encounters: EncounterRecord[] = [];
  let retries = 0;
  const refusals: RetryRefusal[] = [];
  const refusedMoves: RefusedMove[] = [];
  let trialsRolled = 0;
  let closure: PlaythroughResult['closure'] = null;
  let sawCelebration = false;
  let lastMeters = { illumination: 0, separation: 0 };
  /** Every click, newest last: the story a stall report tells. */
  const steps: string[] = [];
  const started = Date.now();

  const fail = async (view: View, why: string): Promise<never> => {
    const where =
      view.screen === 'encounter'
        ? `encounter at ${view.encounter?.sefirah} (${view.encounter?.subPhase})`
        : view.screen === 'threshold'
          ? `Final Threshold (${view.threshold?.subPhase})`
          : `${view.screen} screen`;
    const screenshot = testInfo.outputPath('stall.png');
    await page.screenshot({ path: screenshot, fullPage: true });
    await testInfo.attach('stall', { path: screenshot, contentType: 'image/png' });
    await testInfo.attach('stall-facts', {
      body: JSON.stringify(
        {
          view,
          journeys,
          encounters,
          refusals,
          refusedMoves,
          trialsRolled,
          closure,
          lastSteps: steps.slice(-25),
        },
        null,
        2,
      ),
      contentType: 'application/json',
    });
    throw new Stall(
      `Playthrough stalled on turn ${turn}, phase "${view.phase || 'none'}", ${where}, ` +
        `active player "${view.activePlayer || 'none'}": ${why}`,
    );
  };

  /** Run one click and wait until the screen shows something else. */
  const act = async (view: View, what: string, click: () => Promise<unknown>): Promise<void> => {
    const before = JSON.stringify(view);
    steps.push(`turn ${turn}: ${what}`);
    try {
      await click();
      await expect
        .poll(async () => JSON.stringify(await readView(page)), { timeout: STEP_TIMEOUT_MS })
        .not.toBe(before);
    } catch (error) {
      if (error instanceof Stall) throw error;
      await fail(await readView(page), `"${what}" changed nothing (${firstLine(error)})`);
    }
  };

  /** Like `act`, for a click that may be refused: false when nothing changed. */
  const tryAct = async (
    view: View,
    what: string,
    click: () => Promise<unknown>,
  ): Promise<boolean> => {
    const before = JSON.stringify(view);
    steps.push(`turn ${turn}: ${what}`);
    try {
      await click();
    } catch (error) {
      await fail(await readView(page), `"${what}" could not be clicked (${firstLine(error)})`);
    }
    return expect
      .poll(async () => JSON.stringify(await readView(page)), { timeout: 3_000 })
      .not.toBe(before)
      .then(
        () => true,
        () => false,
      );
  };

  const recordPositions = (view: View): void => {
    for (const token of view.tokens) {
      const position = positionOf(view, token.id);
      if (position === undefined) continue;
      const journey = (journeys[token.id] ??= []);
      if (journey[journey.length - 1] !== position) journey.push(position);
    }
  };

  const recordMeters = (view: View): void => {
    const illumination = Number.parseInt(view.illumination, 10);
    const separation = Number.parseInt(view.separation, 10);
    if (Number.isFinite(illumination) && Number.isFinite(separation)) {
      lastMeters = { illumination, separation };
    }
  };

  // Generous bound on clicks: a turn is a handful of them.
  for (let step = 0; step < MAX_TURNS * 40; step++) {
    const view = await readView(page);
    recordPositions(view);
    recordMeters(view);
    if (Date.now() - started > PLAY_BUDGET_MS) {
      await fail(view, `no end screen after ${PLAY_BUDGET_MS / 1000} s of play`);
    }

    if (view.screen === 'summary') {
      return {
        outcome: view.summaryStatus === 'won' ? 'won' : 'lost',
        turns: turn,
        journeys,
        encounters,
        retryRefusals: refusals,
        refusedMoves,
        trialsRolled,
        closure,
        sawCelebration,
        finalIllumination: Number.parseInt(view.summaryIllumination, 10),
        finalSeparation: Number.parseInt(view.summarySeparation, 10),
      };
    }
    if (view.screen === 'lost') {
      return {
        outcome: 'lost',
        turns: turn,
        journeys,
        encounters,
        retryRefusals: refusals,
        refusedMoves,
        trialsRolled,
        closure,
        sawCelebration,
        finalIllumination: lastMeters.illumination,
        finalSeparation: lastMeters.separation,
      };
    }

    if (view.screen === 'kether-arrival') {
      // #349: the arriving player reads the hold copy, then passes the device.
      await act(view, 'pass from the Crown', () =>
        page.locator('[data-action="kether-arrival-continue"]').click(),
      );
      continue;
    }

    if (view.screen === 'turn-banner') {
      // The banner dismisses itself after a moment: if it goes before the
      // click lands, that is the change `act` waits for, not a stall.
      await act(view, 'dismiss turn banner', () =>
        page
          .getByTestId('turn-banner')
          .click({ timeout: 2_000 })
          .catch(() => undefined),
      );
      continue;
    }

    if (view.screen === 'celebration') {
      sawCelebration = true;
      await act(view, 'celebration Continue', () =>
        page.locator('[data-action="celebration-continue"]').click(),
      );
      continue;
    }

    if (view.screen === 'threshold' && view.threshold) {
      const threshold = view.threshold;
      const screen = page.locator('[data-final-threshold-screen]');
      if (threshold.subPhase === 'trial' && threshold.canResolveTrial) {
        trialsRolled += 1;
        await act(view, 'trial Roll', () =>
          screen.locator('[data-action="kether-trial-resolve"]').click(),
        );
      } else if (threshold.subPhase === 'close' && threshold.confirmEnabled) {
        if (threshold.gapOpen && threshold.stageableSparks > 0) {
          await act(view, 'stage a Spark', () =>
            screen.locator('[data-action="kether-close-stage-spark"]:enabled').first().click(),
          );
        } else {
          closure = {
            projected: Number.parseInt(threshold.projected, 10),
            target: Number.parseInt(threshold.target, 10),
          };
          await act(view, 'Confirm closure', () =>
            screen.locator('[data-action="threshold-confirm"]').click(),
          );
        }
      } else {
        // The hold view: the last player has just stepped into Kether and
        // the hot-seat timer is about to end their turn, which opens the
        // ritual. Nothing to click — but it must not stay.
        await act(view, 'wait at the Crown', async () => undefined);
      }
      continue;
    }

    if (view.screen === 'encounter' && view.encounter) {
      const encounter = view.encounter;
      const dialog = page.locator('[data-encounter-screen]');
      const position = positionOf(view, view.activePlayer);

      if (encounter.subPhase === 'react') {
        if (encounter.result === 'pass') {
          encounters.push({
            turn,
            player: view.activePlayer,
            sefirah: encounter.sefirah,
            result: 'pass',
            retries,
          });
          retries = 0;
          await act(view, 'encounter Continue', () =>
            dialog.locator('[data-action="continue"]').click(),
          );
        } else if (encounter.result === 'fail' && encounter.canRetry && retries < MAX_RETRIES) {
          retries += 1;
          const retried = await tryAct(view, 'retry', () =>
            dialog.locator('[data-fail-choice="retry"]').click(),
          );
          if (!retried) {
            // The dialog offers a retry the game refuses. Note it and take
            // the other button; the spec reports what was noted.
            refusals.push({ turn, player: view.activePlayer, sefirah: encounter.sefirah });
            steps.push(`turn ${turn}: retry refused`);
            retries = MAX_RETRIES;
          }
        } else if (encounter.result === 'fail') {
          encounters.push({
            turn,
            player: view.activePlayer,
            sefirah: encounter.sefirah,
            result: 'fail',
            retries,
          });
          retries = 0;
          await act(view, 'Accept setback', () =>
            dialog.locator('[data-fail-choice="accept"]').click(),
          );
        } else {
          await fail(view, 'the react step shows no result');
        }
        continue;
      }

      if (encounter.subPhase !== 'prep') {
        // The d20 is spinning: wait for the react step.
        await act(view, 'wait for the roll to settle', async () => undefined);
        continue;
      }

      if (encounter.pickerOpen) {
        if (encounter.pickerSelected) {
          await act(view, 'Release this card', () =>
            dialog.locator('[data-action="confirm-burn-discard"]').click(),
          );
        } else {
          const card = spareCard(encounter.pickerCards, position);
          await act(view, `pick card ${card} to release`, () =>
            dialog
              .locator(`[data-burn-discard-picker] [data-arcanum="${card}"]`)
              .first()
              .press('Enter'),
          );
        }
        continue;
      }

      // A burn is owed at Gevurah / Tiferet / Binah, and for every retry (#345).
      const burnsStaged = encounter.stagedCardBurns + encounter.stagedSparkBurns;
      const burnOwed =
        encounter.requiresBurn ||
        encounter.retryRequiresBurn ||
        (encounter.isRetry && burnsStaged === 0);
      if (burnOwed && encounter.canAddCardBurn) {
        await act(view, 'stage a card burn', () =>
          dialog.locator('[data-stepper="cardBurns"] button').nth(1).click(),
        );
        continue;
      }
      if (burnOwed && encounter.canAddSparkBurn) {
        await act(view, 'stage a Spark burn', () =>
          dialog.locator('[data-stepper="sparkBurns"] button').nth(1).click(),
        );
        continue;
      }

      // Chesed: give one card, or the failure counts as hoarding.
      const gift = dialog.locator('[data-modifier="gift-card"]');
      if (encounter.giftsStaged === 0 && encounter.canStartGift) {
        await act(view, 'Add a gift', () => dialog.locator('[data-action="add-gift"]').click());
        continue;
      }
      if (encounter.giftsStaged === 0 && encounter.giftCards.length > 0) {
        const card = spareCard(encounter.giftCards, position);
        await act(view, `pick card ${card} to give`, () =>
          gift.locator(`[data-arcanum="${card}"]`).first().press('Enter'),
        );
        continue;
      }
      if (encounter.giftsStaged === 0 && encounter.giftRecipients > 0) {
        await act(view, 'pick the gift recipient', () =>
          gift.locator(GIFT_RECIPIENT_BUTTON).first().click(),
        );
        continue;
      }

      const ally = encounter.uncheckedAllies[0];
      if (ally !== undefined) {
        await act(view, `ask ${ally} to assist`, () =>
          dialog.locator(`[data-ally="${ally}"] input`).check(),
        );
        continue;
      }

      await act(view, 'Roll', () => dialog.locator('[data-action="roll"]').click());
      continue;
    }

    if (view.screen !== 'play') {
      await act(view, 'wait for a known screen', async () => undefined);
      continue;
    }

    // ── The play surface ────────────────────────────────────────────
    const player = view.activePlayer;
    // A new turn: another player, or the same one again after their turn
    // ended (the other is held at Kether). A move alone does not end a
    // turn: the player stays in `move` and may move again (#298).
    if (view.phase === 'move' && (player !== turnOwner || turnOver)) {
      if (turnOwner !== '') {
        turn += 1;
        if (!movedThisTurn) stuckTurns.set(turnOwner, (stuckTurns.get(turnOwner) ?? 0) + 1);
        else stuckTurns.set(turnOwner, 0);
      }
      if (turn > MAX_TURNS) await fail(view, `no end screen after ${MAX_TURNS} turns`);
      turnOwner = player;
      turnOver = false;
      movedThisTurn = false;
      blocked.clear();
    }

    const position = positionOf(view, player);
    if (position === undefined) {
      await fail(view, `cannot tell where "${player}" stands`);
      continue;
    }

    if (view.meditateDialogOpen) {
      await act(view, 'confirm Meditate', () =>
        page.locator('[data-meditate-confirm-confirm]').click(),
      );
      continue;
    }

    if (view.discardPending) {
      const card = spareCard(view.hand, position);
      await act(view, `discard card ${card}`, () =>
        page.locator(`[data-discard-icon="${card}"]`).first().press('Enter'),
      );
      continue;
    }

    if (view.phase === 'move') {
      const candidates = moveOptions(view, position, blocked);
      const sidestep = (stuckTurns.get(player) ?? 0) >= STUCK_TURNS_BEFORE_SIDESTEP;
      const move = candidates.find((o) => o.gain > 0) ?? (sidestep ? candidates[0] : undefined);
      if (move !== undefined) {
        const board = page.locator('main[data-play-screen]');
        const card = board.locator(`[data-hand] [data-arcanum="${move.arcanum}"]`).first();
        const what = `${player} plays card ${move.arcanum} along path ${move.pathNumber} to ${move.to}`;
        steps.push(`turn ${turn}: ${what}`);
        const before = JSON.stringify(view);
        // Every card in a fan is played by keyboard, here and in the
        // encounter's pickers. Cards and paths are real buttons; a mouse
        // click would have to aim at whatever strip of the card its
        // neighbour leaves uncovered, which is layout, not game.
        try {
          await card.press('Enter');
          await expect(card).toHaveAttribute('data-selected', 'true');
          await board.locator(`[data-path="${move.pathNumber}"]`).press('Enter');
        } catch (error) {
          await fail(await readView(page), `"${what}" could not be played (${firstLine(error)})`);
        }
        const moved = await expect
          .poll(
            async () => {
              const after = await readView(page);
              if (move.to !== 'kether') return positionOf(after, player);
              // The arrival banner (#349) renders one pass after the
              // token reaches the Crown, and then covers the next
              // player's surface. A view read in between offers buttons
              // the banner is about to cover, and a click on one waits
              // out its timeout (#442). So the step has landed only when
              // the banner is up. The last player's step opens the
              // ritual directly.
              return after.screen === 'kether-arrival' || after.screen === 'threshold'
                ? 'kether'
                : undefined;
            },
            { timeout: 5_000 },
          )
          .toBe(move.to)
          .then(
            () => true,
            () => false,
          );
        if (moved) {
          movedThisTurn = true;
          // The last step into Kether opens the ritual, which hides the
          // Tree: record the arrival here, where it is known.
          const journey = (journeys[player] ??= []);
          if (journey[journey.length - 1] !== move.to) journey.push(move.to);
          continue;
        }
        const after = await readView(page);
        // A step that ends the game in a loss takes the Tree away: the
        // top of the loop reports the loss.
        if (after.screen === 'lost') continue;
        if (move.to === 'kether' && positionOf(after, player) === 'kether') {
          await fail(
            after,
            `"${what}" reached the Crown, but neither the arrival banner nor the ritual appeared`,
          );
        }
        if (JSON.stringify(after) !== before) {
          // A card spent without a step, or a token on the wrong Sefirah:
          // the game went on, but not where the Tree said it would.
          await fail(after, `"${what}" changed the screen but the token is not at ${move.to}`);
        }
        // Refused: the Tree offered a path the game will not take. Try
        // something else; the spec asserts on what was refused.
        steps.push(`turn ${turn}: refused`);
        refusedMoves.push({ turn, player, pathNumber: move.pathNumber, to: move.to });
        blocked.add(move.pathNumber);
        continue;
      }
      if (view.canMeditate) {
        await act(view, 'Meditate', () => page.locator('[data-action="meditate"]').click());
        continue;
      }
      if (view.canEndTurn) {
        turnOver = true;
        await act(view, 'End turn', () => page.locator('[data-action="end-turn"]').click());
        continue;
      }
      await fail(view, 'no move, no Meditate and no End turn on offer');
      continue;
    }

    if (view.phase === 'end') {
      // The hot-seat timer ends the turn on its own; clicking is faster.
      // Either way the next thing on screen is the next turn.
      turnOver = true;
      await act(view, 'End turn', () =>
        page
          .locator('[data-action="end-turn"]')
          .click({ timeout: 2_000 })
          .catch(() => undefined),
      );
      continue;
    }

    await act(view, `wait out phase "${view.phase}"`, async () => undefined);
  }

  return fail(await readView(page), 'ran out of steps');
}
