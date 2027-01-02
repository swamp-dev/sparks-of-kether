import { test, expect, type Page } from '@playwright/test';

/**
 * #355 — the over-cap discard flow (End turn with more than 5 cards).
 *
 *  - A 7-card fan (the largest a Meditate at the cap can produce) is
 *    fully inside the viewport at 1440 and 1024 px wide, at rest and
 *    with its outermost cards hovered.
 *  - The banner names the control the player has to press.
 *  - Shedding the last owed card completes the End turn the player
 *    already asked for.
 */

test.skip(
  !process.env['PLAYWRIGHT_BROWSERS_INSTALLED'],
  'Set PLAYWRIGHT_BROWSERS_INSTALLED=1 after `pnpm exec playwright install chromium`',
);

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
] as const;

// Same walk as `walkToPlayScreen` in `e2e/hand-action-bar.spec.ts`:
// two hot-seat players (Aries, Leo), rituals skipped.
async function walkToPlayScreen(page: Page): Promise<void> {
  await page.getByRole('button', { name: '2' }).click();

  await page.locator('[data-zodiac-sign-picker]').waitFor();
  await page.getByRole('button', { name: /^Confirm Aries$/ }).click();
  await page.locator('[data-action="skip-ceremony"]').click();
  await page.getByRole('button', { name: /^continue$/i }).click();

  await page.locator('[data-zodiac-sign-picker]').waitFor();
  const nextArrow = page.getByRole('button', { name: /^Next sign$/ }).first();
  for (let i = 0; i < 3; i++) {
    await nextArrow.click();
  }
  await page.getByRole('button', { name: /^Confirm Leo$/ }).click();
  await page.locator('[data-action="skip-ceremony"]').click();
  await page.getByRole('button', { name: /^continue$/i }).click();

  await page.getByRole('button', { name: /^begin$/i }).click();
  await page.waitForLoadState('networkidle');
}

async function meditate(page: Page): Promise<void> {
  await page.locator('[data-action="meditate"]').click();
  await page.locator('[data-meditate-confirm-confirm]').click();
}

/**
 * STARTING_HAND_SIZE = 3, HAND_CAP = 5, Meditate draws 2. Each player
 * meditates to 5 and ends the turn; Player 1 then meditates to 7.
 */
async function meditateToSevenCards(page: Page): Promise<void> {
  for (let turn = 0; turn < 2; turn++) {
    await meditate(page);
    await page.locator('[data-action="end-turn"]').click();
  }
  await meditate(page);
  await expect(page.locator('[data-hand-fan] [data-card-slot]')).toHaveCount(7);
}

/** Waits until no CSS transition or animation is running in the hand. */
async function handSettled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const hand = document.querySelector('[data-hand]');
    if (!hand) throw new Error('no [data-hand] on the page');
    const running = hand
      .getAnimations({ subtree: true })
      .filter((animation) => animation.playState !== 'finished');
    await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)));
  });
}

interface Edge {
  readonly slot: string;
  readonly left: number;
  readonly right: number;
}

/** Every card slot whose box leaves the viewport on the left or right. */
async function slotsOutsideViewport(page: Page, width: number): Promise<Edge[]> {
  const edges = await page.evaluate(() =>
    [...document.querySelectorAll('[data-hand-fan] [data-card-slot]')].map((slot) => {
      const r = slot.getBoundingClientRect();
      return { slot: slot.getAttribute('data-card-slot') ?? '?', left: r.left, right: r.right };
    }),
  );
  return edges.filter((edge) => edge.left < 0 || edge.right > width);
}

for (const viewport of VIEWPORTS) {
  test.describe(`7-card fan at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('is fully inside the viewport, at rest and with an outer card hovered', async ({
      page,
    }) => {
      await page.goto('/play?seed=1492');
      await page.waitForLoadState('networkidle');
      await walkToPlayScreen(page);
      await meditateToSevenCards(page);
      await handSettled(page);

      expect(await slotsOutsideViewport(page, viewport.width), 'at rest').toEqual([]);

      const fan = page.locator('[data-hand-fan]');
      for (const slot of [0, 6]) {
        const card = await fan.locator(`[data-card-slot="${slot}"]`).boundingBox();
        if (!card) throw new Error(`card slot ${slot} has no bounding box`);
        // The fan peeks at rest: hover the strip that is on screen.
        await page.mouse.move(card.x + card.width / 2, viewport.height - 20);
        await expect(fan.locator('[data-magnified="true"]')).toHaveCount(1);
        await handSettled(page);
        expect(
          await slotsOutsideViewport(page, viewport.width),
          `with card ${slot} hovered`,
        ).toEqual([]);
      }
    });
  });
}

for (const viewport of VIEWPORTS) {
  test.describe(`shed-to-cap at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('the last owed discard ends the turn without a second End turn click', async ({
      page,
    }) => {
      await page.goto('/play?seed=1492');
      await page.waitForLoadState('networkidle');
      await walkToPlayScreen(page);
      await meditateToSevenCards(page);

      const screen = page.locator('[data-play-screen]');
      const playerOne = await screen.getAttribute('data-active-player');
      expect(playerOne).not.toBeNull();

      const bar = page.locator('[data-action-bar]');
      const barBefore = await bar.boundingBox();

      await page.locator('[data-action="end-turn"]').click();
      const banner = page.locator('[data-discard-status]');
      await expect(banner).toContainText('Shed 2 Cards');
      // The status sits in the action bar, clear of the Tree and of the
      // raised hand, and does not make the bar taller: the Tree's height
      // budget counts on a one-row bar.
      await expect(bar.locator('[data-discard-status]')).toBeVisible();
      expect((await bar.boundingBox())?.height).toBe(barBefore?.height);
      // The banner shows the same icon as the overlay on each card.
      await expect(banner.locator('[data-discard-glyph]')).toBeVisible();
      await expect(banner).not.toContainText('✕');
      // A discard is owed: End turn cannot do anything until it is paid.
      await expect(page.locator('[data-action="end-turn"]')).toBeDisabled();

      await page.locator('[data-discard-icon]').first().click();
      await expect(banner).toContainText('Shed 1 Card');
      await expect(screen).toHaveAttribute('data-active-player', playerOne ?? '');

      await page.locator('[data-discard-icon]').first().click();
      await expect(banner).toHaveCount(0);
      await expect(screen).not.toHaveAttribute('data-active-player', playerOne ?? '');
    });
  });
}
