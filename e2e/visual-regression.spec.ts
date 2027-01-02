import { test, expect, type Page } from '@playwright/test';

// #12: demo-ritual-mobile baseline updated for styled skip button (+34px height).
// #11: demo-ritual baselines updated for gloss label addition (mobile and tablet re-rendered).
/**
 * Visual regression — pixel-diff every public route at three viewport
 * sizes against committed baselines. A future "tighten this padding by
 * 4 px" that breaks the wave-3 polish established by Epic #118 fails
 * this test. A swap between two close colours may not: see the limit
 * noted at `maxDiffPixels` below.
 *
 * Routes mirror `screenshots.review.spec.ts`. Viewports mirror that
 * file's desktop / tablet / mobile triple. Baselines live under
 * `e2e/visual-regression.spec.ts-snapshots/` (Playwright's default
 * location keyed off the spec filename) and are committed.
 *
 * The comparison only runs inside the pinned Playwright container
 * image (`pnpm e2e:ci` locally, the `end-to-end (playwright)` job on
 * hosted CI). The image fixes Chromium, its system libraries and the
 * system fonts, so the baselines, a local run and a hosted run all
 * render the same pixels. The app's web fonts still come from Google
 * Fonts when the dev server compiles: if a run could not reach it, the
 * text is in a fallback font, and such a run must never produce
 * baselines. A plain `pnpm e2e` on the host skips this spec: the
 * host's fonts differ, and a diff there says nothing about the change.
 *
 * Update workflow when an intentional UI change ships:
 *
 *   1. Make the change.
 *   2. Run `pnpm e2e:ci visual-regression --update-snapshots`.
 *   3. Inspect the new baselines visually.
 *   4. Commit them as part of the same PR as the UI change.
 *
 * Platform note: Playwright auto-suffixes baseline filenames with
 * `{browserName}-{platform}` (e.g. `home-desktop-chromium-linux.png`).
 * The container is Linux, so only the `-linux.png` baselines exist.
 *
 * Test assertions use `animations: 'disabled'` so CSS transitions don't
 * cause spurious diffs.
 *
 * Pages with realtime / long-poll connections may flake on
 * `waitForLoadState('networkidle')` (the connection never goes idle).
 * If a future page uses Supabase Realtime or SSE in its baseline
 * render, switch its sentinel to `page.waitForSelector('[data-testid="page-ready"]')`
 * or equivalent rather than networkidle.
 */

test.skip(
  !process.env['PLAYWRIGHT_BROWSERS_INSTALLED'],
  'Set PLAYWRIGHT_BROWSERS_INSTALLED=1 after `pnpm exec playwright install chromium`',
);

// `playwright.config.ts` refuses to start in CI without this variable,
// so the skip can never hide the comparison on hosted CI.
test.skip(
  !process.env['PLAYWRIGHT_IN_CONTAINER'],
  'Visual comparison only runs in the pinned Playwright image: use `pnpm e2e:ci`',
);

// Walk the full setup pipeline (#255 sign-picker → ritual → lobby →
// PlayScreen) so the `play-mid-game` baseline lands on the live play
// surface, not the default ZodiacSignPicker (#492). Picked signs are
// stable (Aries / Leo) and the ritual is skipped via the
// "skip — roll all remaining" button so the walker is deterministic.
// Mirrors `walkToPlayScreen` in `e2e/screenshots.review.spec.ts`;
// kept inline here rather than extracted because the screenshots
// review spec is dev-tooling-only (gated on `PLAYWRIGHT_RUN_REVIEW=1`)
// and shouldn't be imported from a CI-gated spec.
async function walkToPlayScreen(page: Page): Promise<void> {
  // #275: count-picker is now the first phase — select 2 players before sign.
  await page.getByRole('button', { name: '2' }).click();

  // P1 sign → P1 ritual → P1 summary continue.
  await page.locator('[data-zodiac-sign-picker]').waitFor();
  await page.getByRole('button', { name: /^Confirm Aries$/ }).click();
  await page.locator('[data-action="skip-ceremony"]').click();
  await page.getByRole('button', { name: /^continue$/i }).click();

  // P2 sign: Aries taken; #370 opens picker on first available
  // (taurus). Three Next clicks reach leo: taurus → gemini → cancer → leo.
  await page.locator('[data-zodiac-sign-picker]').waitFor();
  const nextArrow = page.getByRole('button', { name: /^Next sign$/ }).first();
  for (let i = 0; i < 3; i++) {
    await nextArrow.click();
  }
  await page.getByRole('button', { name: /^Confirm Leo$/ }).click();

  // P2 ritual → P2 summary continue.
  await page.locator('[data-action="skip-ceremony"]').click();
  await page.getByRole('button', { name: /^continue$/i }).click();

  // Lobby: Begin lands on the live PlayScreen. Activate it from the
  // keyboard with the pointer parked in the viewport corner, never
  // with a click. A click leaves the pointer where Begin was, and on
  // the tablet and mobile viewports a hand card mounts under that
  // spot. The card then takes a hover, which magnifies it (#579) and
  // lights its path on the Tree, and moving the pointer away
  // afterwards did not always clear the light: one tablet capture in
  // three or four carried a lit path (2038 px, #382), which the old
  // 3.5% threshold hid. With the pointer never over the hand, no
  // hover starts.
  await page.mouse.move(0, 0);
  await page.getByRole('button', { name: /^begin$/i }).press('Enter');
  await page.waitForLoadState('networkidle');

  // Guard for the same thing: no path is lit when we capture.
  await expect(page.locator('[data-card-lit="true"]')).toHaveCount(0);
}

// Wait for the encounter's framing line to finish before the capture
// (#397). `EncounterScreen` shows the avatar's framing `DialogueLine`
// on mount and removes it from a `setTimeout` in `RevealLine` (about
// 840 ms for the demo's 14-word line), which makes the page shorter:
// 1180 px → 1055 px on desktop and tablet, 1210 px → 1059 px on
// mobile. The baseline is the collapsed state. Neither `networkidle`
// nor `animations: 'disabled'` waits for a JS timer, so a capture that
// landed before it fired saw the tall page and failed.
//
// `/demo/challenge` without `?door=open` has no player-response line,
// so once the framing line completes no `DialogueLine` is mounted.
async function waitForFramingLine(page: Page): Promise<void> {
  await expect(
    page.locator('[data-encounter-prep-stage][data-framing-complete="true"]'),
  ).toBeVisible();
  await expect(page.locator('[data-dialogue-line]')).toHaveCount(0);
}

// Open the "Choose a card to release" picker and select a card, so the
// capture shows the tallest state of the dialog: picker, selection and
// confirm row (#353). Everything is driven from the keyboard with the
// pointer parked in the corner, for the reason `walkToPlayScreen`
// gives: a hovered hand card magnifies, and the capture would depend
// on where the last click left the pointer.
async function openReleasePicker(page: Page): Promise<void> {
  await waitForFramingLine(page);
  await page.mouse.move(0, 0);
  const dialog = page.getByRole('dialog');
  await dialog.locator('[data-stepper="cardBurns"] button:last-of-type').press('Enter');
  await dialog.getByRole('button', { name: /^Roll$/ }).press('Enter');
  const picker = dialog.locator('[data-burn-discard-picker]');
  await picker.locator('[data-arcanum]').first().press('Enter');
  const confirm = picker.getByRole('button', { name: 'Release this card' });
  await expect(confirm).toBeInViewport({ ratio: 1 });
  // Focus on the confirm button: a stable, unmagnified hand.
  await confirm.focus();
}

interface Route {
  readonly path: string;
  readonly slug: string;
  /**
   * Expected HTTP status. Defaults to "any 2xx/3xx" (`< 400`). Set
   * explicitly only for routes that are expected to render at a
   * non-2xx status — currently the 404 page (#369), where the whole
   * point of the baseline is "this status code surfaces the themed
   * page, not the framework default".
   */
  readonly expectedStatus?: number;
  /**
   * Optional setup driver run after `goto` and before capture. Used
   * to walk a route past its default landing into a more meaningful
   * state (e.g. mid-game PlayScreen for #492 — the default `/play`
   * route lands on the ZodiacSignPicker; without a walker the
   * baseline never sees the live play surface).
   */
  readonly setup?: (page: Page) => Promise<void>;
}

const ROUTES: readonly Route[] = [
  { path: '/', slug: 'home' },
  { path: '/about', slug: 'about' },
  { path: '/play', slug: 'play' },
  // /play after the full setup pipeline → live PlayScreen (#492).
  // The default `play` baseline above lands on the ZodiacSignPicker;
  // this entry walks through to the live play surface so a regression
  // that breaks the `lg+` PlayScreen layout (e.g. reverting #411's
  // `lg:gap-3` to `gap-3`) actually trips a CI gate.
  //
  // `?seed=1492` pins the play-stream RNG (per `lib/play-seed.ts`)
  // so the StatSheet stat values + Hand card draw are deterministic
  // run-to-run. Without the query param `Date.now()` provides the
  // seed and every CI run produces a different baseline.
  {
    path: '/play?seed=1492',
    slug: 'play-mid-game',
    setup: walkToPlayScreen,
  },
  { path: '/tokens', slug: 'tokens' },
  { path: '/demo/cards', slug: 'demo-cards' },
  { path: '/demo/challenge', slug: 'demo-challenge', setup: waitForFramingLine },
  // #353: the dialog in the overlay `PlayScreen` uses, release picker
  // open. A dialog that outgrows the viewport again shows up here as a
  // cut-off title or a missing confirm row.
  {
    path: '/demo/challenge?modal=1',
    slug: 'demo-challenge-picker',
    setup: openReleasePicker,
  },
  { path: '/demo/hand', slug: 'demo-hand' },
  { path: '/demo/icons', slug: 'demo-icons' },
  { path: '/demo/meters', slug: 'demo-meters' },
  { path: '/demo/ritual', slug: 'demo-ritual' },
  { path: '/demo/shell-panel', slug: 'demo-shell-panel' },
  { path: '/demo/stat-sheet', slug: 'demo-stat-sheet' },
  { path: '/demo/tokens', slug: 'demo-tokens' },
  { path: '/demo/tree', slug: 'demo-tree' },
  // #320 Codex baselines. Per the ticket's acceptance criteria the
  // four landing surfaces are covered: index, one Sefirah (Tiferet —
  // most-connected), one Arcanum (Death — high-symbol-content), one
  // Path (22 / Justice — Lamed). The other 51 detail pages share the
  // same component shells so a regression on one would surface on
  // these four.
  { path: '/codex', slug: 'codex' },
  { path: '/sefirah/tiferet', slug: 'sefirah-tiferet' },
  { path: '/arcana/13', slug: 'arcana-13' },
  { path: '/path/22', slug: 'path-22' },
  // #369 themed 404. Hit a deliberately-bogus URL so the framework
  // serves `app/not-found.tsx`. Pinning the baseline guarantees a
  // regression to the bare Next.js default surfaces here, not in
  // production.
  {
    path: '/this-route-does-not-exist-369',
    slug: 'not-found',
    expectedStatus: 404,
  },
];

interface Viewport {
  readonly name: string;
  readonly width: number;
  readonly height: number;
}

const VIEWPORTS: readonly Viewport[] = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 375, height: 667 },
];

for (const viewport of VIEWPORTS) {
  test.describe(`viewport ${viewport.name} (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const route of ROUTES) {
      test(`regression ${route.slug}`, async ({ page }) => {
        const response = await page.goto(route.path);
        await page.waitForLoadState('networkidle');
        if (route.expectedStatus !== undefined) {
          expect(
            response?.status(),
            `expected status ${route.expectedStatus} from ${route.path} (${viewport.name})`,
          ).toBe(route.expectedStatus);
        } else {
          expect(
            response?.status(),
            `expected a 2xx response from ${route.path} (${viewport.name})`,
          ).toBeLessThan(400);
        }

        if (route.setup) {
          // The outer `waitForLoadState('networkidle')` above only
          // covers the initial `goto` landing page. Setup walkers
          // drive React-state transitions (no second navigation), so
          // any post-walker stabilization must happen inside the
          // walker itself (e.g. `walkToPlayScreen` ends with its own
          // `waitForLoadState('networkidle')`).
          await route.setup(page);
        }

        await expect(page).toHaveScreenshot(`${route.slug}-${viewport.name}.png`, {
          fullPage: true,
          animations: 'disabled',
          // Baselines and every comparison come from the same
          // container image, so the render is reproducible: three
          // local runs in a row differed from the baselines by 0
          // pixels (#382). The allowance is a fixed pixel count, not
          // a ratio, so a tall page gets no more slack than a short
          // one. 300 px is well under the smallest regression seen
          // so far (one lit Tree path, 2038 px). The old 3.5% ratio
          // allowed up to 168 000 px on the tallest page and had let
          // a typeface change through.
          //
          // Limit: Playwright's per-pixel colour tolerance
          // (`threshold`, default 0.2) is unchanged, so a swap
          // between two close colours does not count as a diff.
          //
          // If a run exceeds the allowance with no UI change, find
          // the new source of noise instead of raising it.
          maxDiffPixels: 300,
        });
      });
    }
  });
}
