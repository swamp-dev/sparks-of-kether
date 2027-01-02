import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * #353 — the encounter dialog must stay inside the viewport when the
 * "Choose a card to release" picker opens. Before the fix the dialog
 * grew past a laptop viewport: the title was cut off above the top
 * edge and "Release this card" sat below the bottom edge. The primary
 * actions (Roll, then Continue or Retry / Accept) stay in view too.
 *
 * `/demo/challenge?modal=1` hosts the dialog in the same overlay
 * `PlayScreen` uses, with a full five-card hand.
 */

test.skip(
  !process.env['PLAYWRIGHT_BROWSERS_INSTALLED'],
  'Set PLAYWRIGHT_BROWSERS_INSTALLED=1 after `pnpm exec playwright install chromium`',
);

const VIEWPORTS = [
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  // Playtest 2027-01-02 bug 9: a phone.
  { width: 375, height: 667 },
] as const;

// `toBeInViewport({ ratio: 1 })` also fails for an element that an
// ancestor's scroll region clips, which a bounding-box comparison with
// the viewport cannot see.
async function expectFullyInView(target: Locator, what: string): Promise<void> {
  await expect(target, what).toBeInViewport({ ratio: 1 });
}

async function expectPageDoesNotScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  );
  expect(overflow, 'page scroll height beyond the viewport').toBeLessThanOrEqual(0);
}

for (const viewport of VIEWPORTS) {
  test(`release picker stays inside a ${viewport.width}x${viewport.height} viewport`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    // `door=open` adds the Soul Door banner and the player's sign line:
    // the tallest content the demo can show.
    await page.goto('/demo/challenge?modal=1&door=open');

    const dialog = page.getByRole('dialog');
    const title = dialog.getByRole('heading', { name: /^Challenge:/ });
    const roll = dialog.getByRole('button', { name: /^Roll$/ });
    await expectFullyInView(dialog, 'dialog before the picker');
    await expectFullyInView(title, 'title before the picker');
    await expectFullyInView(roll, 'Roll before the picker');
    await expectFullyInView(dialog.locator('[data-action="cancel"]'), 'Cancel before the picker');

    // The burn stepper may sit below the fold of the scrolling body;
    // Playwright scrolls it into view to click, as a player would.
    await dialog.locator('[data-stepper="cardBurns"] button:last-of-type').click();
    await roll.click();

    const picker = dialog.locator('[data-burn-discard-picker]');
    await expectFullyInView(picker.getByText('Choose a card to release'), 'picker heading');
    await expectFullyInView(title, 'title with the picker open');

    await picker.locator('[data-arcanum]').first().click();
    const confirm = picker.getByRole('button', { name: 'Release this card' });
    await expectFullyInView(confirm, 'confirm button');
    await expectFullyInView(title, 'title with a card selected');
    await expectFullyInView(dialog, 'dialog with a card selected');
    await expectPageDoesNotScroll(page);

    // After the roll the way out (Continue, or Retry / Accept) is in view.
    await confirm.click();
    const wayOut = dialog.locator('[data-action="continue"], [data-fail-choice="accept"]');
    await expect(wayOut).toBeVisible({ timeout: 15_000 });
    await expectFullyInView(wayOut, 'react action');
    await expectFullyInView(title, 'title in the react phase');
    await expectPageDoesNotScroll(page);
  });
}
