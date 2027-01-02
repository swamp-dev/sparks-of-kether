import { test, expect, type Page } from '@playwright/test';

/**
 * #428 — the hand fan and the action bar never share pixels at
 * desktop widths, with the hand at rest (72 px peek) or raised (a
 * card hovered). Reduced motion keeps the fan raised for the whole
 * game, so the raised case is a permanent state for those players.
 *
 * The fan's own box is not enough: a magnified card is lifted and
 * scaled with a transform, which does not grow `[data-hand-fan]`.
 * Every card slot is measured as well.
 */

test.skip(
  !process.env['PLAYWRIGHT_BROWSERS_INSTALLED'],
  'Set PLAYWRIGHT_BROWSERS_INSTALLED=1 after `pnpm exec playwright install chromium`',
);

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
] as const;

interface Box {
  readonly label: string;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

// Same walk as `walkToPlayScreen` in `e2e/visual-regression.spec.ts`:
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

async function measure(page: Page): Promise<{ bar: Box; tree: Box; hand: Box[] }> {
  return page.evaluate(() => {
    const box = (el: Element, label: string) => {
      const r = el.getBoundingClientRect();
      return { label, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    const bar = document.querySelector('[data-action-bar]');
    const fan = document.querySelector('[data-hand-fan]');
    if (!bar) throw new Error('no [data-action-bar] on the page');
    if (!fan) throw new Error('no [data-hand-fan] on the page');
    const tree = document.querySelector('[data-tree-root]');
    if (!tree) throw new Error('no [data-tree-root] on the page');
    const slots = [...document.querySelectorAll('[data-hand-fan] [data-card-slot]')];
    return {
      bar: box(bar, 'action bar'),
      tree: box(tree, 'tree'),
      hand: [
        box(fan, 'hand fan'),
        ...slots.map((slot) => box(slot, `card slot ${slot.getAttribute('data-card-slot')}`)),
      ],
    };
  });
}

function intersects(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function overlapping(bar: Box, hand: readonly Box[]): string[] {
  return hand.filter((box) => intersects(bar, box)).map((box) => box.label);
}

for (const viewport of VIEWPORTS) {
  test.describe(`hand fan and action bar at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('do not overlap at rest or with a card hovered', async ({ page }) => {
      await page.goto('/play?seed=1492');
      await page.waitForLoadState('networkidle');
      await walkToPlayScreen(page);

      const fan = page.locator('[data-hand-fan]');
      const firstCard = fan.locator('[data-card-slot="0"]');
      await firstCard.waitFor();
      await handSettled(page);

      // At rest the fan peeks above the viewport's bottom edge.
      const rest = await measure(page);
      const fanAtRest = rest.hand[0];
      expect(fanAtRest?.top, 'the fan is at rest (peeking)').toBeGreaterThan(viewport.height - 100);
      expect(rest.hand.length, 'the hand has cards to measure').toBeGreaterThan(1);
      // A hidden bar (an empty box) would pass every overlap check.
      expect(rest.bar.bottom - rest.bar.top, 'the action bar is on screen').toBeGreaterThan(40);
      expect(rest.bar.right - rest.bar.left, 'the action bar is on screen').toBeGreaterThan(200);
      expect(overlapping(rest.bar, rest.hand), 'overlap with the hand at rest').toEqual([]);
      // The bar's move must not push the Tree under the resting hand:
      // Malkuth, where every player starts, is the Tree's bottom node.
      expect(rest.tree.bottom, 'the Tree ends above the resting hand').toBeLessThanOrEqual(
        fanAtRest?.top ?? 0,
      );

      // Hover the part of the first card that peeks into the viewport.
      const card = await firstCard.boundingBox();
      if (!card) throw new Error('first card has no bounding box');
      await page.mouse.move(card.x + card.width / 2, viewport.height - 20);
      await expect(fan.locator('[data-magnified="true"]')).toHaveCount(1);
      await handSettled(page);

      const raised = await measure(page);
      const fanRaised = raised.hand[0];
      expect(fanRaised?.bottom, 'the fan is raised').toBeLessThanOrEqual(viewport.height + 1);
      expect(overlapping(raised.bar, raised.hand), 'overlap with a card hovered').toEqual([]);
    });
  });
}
