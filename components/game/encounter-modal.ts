/**
 * Overlay classes for the encounter dialog (#353). `PlayScreen` and
 * the `/demo/challenge?modal=1` capture route share them so the
 * visual-regression baseline shows the dialog as it sits in play.
 *
 * The dialog is capped to the viewport height. `EncounterScreen` pins
 * its header and scrolls its body inside that cap, so the page never
 * scrolls and the title is never cut off.
 */

/**
 * #38: full-screen overlay on narrow viewports — the dialog's 448 px
 * max-width is wider than a 320 px phone, so the outer padding drops
 * below `sm:` and the dialog reaches the edges.
 */
export const ENCOUNTER_BACKDROP_CLASS =
  'fixed inset-0 z-50 flex items-center justify-center bg-ground/80 p-0 sm:p-4';

/**
 * Below `sm:` the dialog fills the screen (#38); from `sm:` up it is
 * centred at 28rem and as tall as its content, up to the viewport
 * less the backdrop padding. `dvh` follows a phone's collapsing
 * browser bars.
 */
export const ENCOUNTER_DIALOG_CLASS =
  'h-[100dvh] w-full sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:max-w-md';
