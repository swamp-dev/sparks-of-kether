import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * #353 — the encounter dialog must stay inside the viewport when the
 * "Choose a card to release" picker opens. Before the fix the dialog
 * grew past a laptop viewport: the title was cut off above the top
 * edge and "Release this card" sat below the bottom edge.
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

async function expectInsideViewport(page: Page, target: Locator, what: string): Promise<void> {
  await expect(target, what).toBeVisible();
  const box = await target.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error(`${what}: no bounding box or viewport`);
  expect(box.y, `${what}: top edge`).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, `${what}: bottom edge`).toBeLessThanOrEqual(viewport.height);
}

for (const viewport of VIEWPORTS) {
  test(`release picker stays inside a ${viewport.width}x${viewport.height} viewport`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/demo/challenge?modal=1');

    const dialog = page.getByRole('dialog');
    const title = dialog.getByRole('heading', { name: /^Challenge:/ });
    await expectInsideViewport(page, dialog, 'dialog before the picker');
    await expectInsideViewport(page, title, 'title before the picker');

    await dialog.locator('[data-stepper="cardBurns"] button:last-of-type').click();
    await dialog.getByRole('button', { name: /^Roll$/ }).click();

    const picker = dialog.locator('[data-burn-discard-picker]');
    await expectInsideViewport(
      page,
      picker.getByText('Choose a card to release'),
      'picker heading',
    );
    await expectInsideViewport(page, title, 'title with the picker open');

    await picker.locator('[data-arcanum]').first().click();
    await expectInsideViewport(
      page,
      picker.getByRole('button', { name: 'Release this card' }),
      'confirm button',
    );
    await expectInsideViewport(page, title, 'title with a card selected');
    await expectInsideViewport(page, dialog, 'dialog with a card selected');
  });
}
