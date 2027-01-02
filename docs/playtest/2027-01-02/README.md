# Playtest — 2027-01-02

**Operator:** Claude (session start: `2027-01-02T06:02:15Z`).
**Build:** `a64648e` on `docs/411-playtest-review-shipped-fixes` (`origin/main`
when the playtest started; `main` has since gained #413, a test-only change that closes #397).
**Coverage:** scripted anchors (60 of 63 captures via `pnpm screenshots`) +
freeform exploration (about 35 min, 76 captures): four seeded hot-seat
games, 2 players (Aries, Taurus), desktop 1440x900 — game 1 `/play?seed=7`
to the Final Threshold (12 turns), game 2 `/play?seed=375` from setup to the
journey summary (48 turns, won), game 3 `/play?seed=375` to a player held at
the Crown (21 turns), game 4 `/play?seed=7` for the path hit target and the
mobile pass (375x667: encounter, play, home, setup, `/demo/final-threshold`,
404, Codex). All 54 Codex routes answer 200.
**Skipped:** multiplayer paths (off by default). `play-sign-picker` anchor
(all 3 viewports): the review spec's setup is stale, see bug 1. No game was
lost, so the loss screen (#405) was not seen. #347 (setback strands the
player) is known and in flight; no setback was accepted.
**Captures:** 12 PNGs are committed next to this file, a selection; the
tables and findings mark them with ✓. The other file names are a record of
what the operator looked at: those PNGs were not committed. Anchors can be
regenerated with `pnpm screenshots`; the freeform ones by the repro steps.

## Verdict

`ship-with-followups`. A hot-seat game can now be played from setup to an
ending: the celebration after **Confirm closure** is the best moment in the
game, and every shipped fix that could be replayed holds (#344, #345, #362,
#369, #394, #396). The weakest screens are the ones around that ending: the
Final Threshold is a panel of plain "Stage Victory" buttons, and the journey
summary is a table with no way out. Of the 2026-10-14 list, 14 of 16 tickets
are still open and 12 of them still reproduce, so a first-time player meets the same
confusions as in October: silent arrival at the Crown, Twists with no
control, a modal taller than the screen. The promise of a cooperative game
does not land yet: one player reaches the Crown early and sits out (8 turns
in game 1, 22 in game 2), gifts raise Illumination past its own maximum with
no risk, and most checks cannot fail. Symbolic and magical: yes, in the
ritual, the avatars and the ending. Fun for two: not yet.

## Shipped-fix review

Tickets from the 2026-10-14 playtest (#344–#359) plus later player-facing
fixes closed by a merged PR. Verdict: **fixed**, **partly fixed**, **not
fixed**, or **open** (no fix shipped; says whether it still reproduces), or **not replayed** (says why).

| Ticket | Shipped in | Verdict | Evidence |
|---|---|---|---|
| #344 burn consumes two cards | PR #364 | **Fixed.** Hod, 6-card hand, 1 burn staged, released The Tower: hand 6 → 5, result `6 + 11 + 3 = 20`. Same at Tiferet (twice). | `pt-27-hod-release-picker.png` ✓, `pt-29-hod-react.png` |
| #345 free re-roll after a fail | PR #368 | **Fixed.** Tiferet fail (`1 + 7 + 3 = 11 vs 14`), Retry: Roll disabled, "A retry costs a sacrifice — burn a card or a Spark before you roll again.", prior burn shown as spent; a forced click does nothing; new burn → `3 + 7 + 6 = 16`, one more card gone. | `pt-31-tiferet-react.png`, `pt-32-tiferet-retry-prep.png` ✓, `pt-33-tiferet-retry-result.png` |
| #362 spark-only retry flag | PR #368 | **Fixed**, copy left over. Chokmah fail (`2 + 8 + 0 = 10 vs 14`) with no burn, Retry: the retry block shows and Roll is off until a burn is staged; one Spark staged → `4 + 8 + 5 = 17 vs 14`, Pass. The block counts cards only: "0 cards burned, +5 modifier" (bug 13). | `g2-11-chokmah-fail.png`, `g2-12-chokmah-retry-prep.png`, `g2-13-chokmah-retry-spark-staged.png` ✓, `g2-14-chokmah-retry-result.png` |
| #376 Kether-held hand deadlock | PR #402 | **Not replayed: cannot be set up by hand.** Tried in game 3: Player 1 entered the Crown on The High Priestess while holding The Fool and The Magician (the other two Crown cards). No loss fired, which is correct: the played card is in the discard pile and `canReachKether` (`engine/endgame.ts:144`) counts it. A real `stranded` loss needs a frozen hand that holds every card of a cut around the climber, none of them played on the way up. The unit tests of PR #402 are the evidence for the fix. | `g3-03-p1-before-crown.png`, `g3-04-after-crown-800ms.png` |
| #394 end screen after Confirm closure | PR #404 | **Fixed** for a win. Game 2: both trials rolled, closure read `25 / 6`, Confirm closure → celebration (`dark` at 0.4 s, `bloom` at 1.5 s, `reveal` at 4 s) → Continue → journey summary, status `won`. The loss screen was not reached (no game was lost). Left over: the summary is a dead end (bug 11). | `g2-22-closure-window.png` ✓, `g2-23-after-confirm-4000ms.png` ✓, `g2-24-journey-summary.png` ✓ |
| #396 Chesed with a gift shows Fail | PR #407 | **Fixed.** The ticket's own case, seed 375, turn 19, Player 2 at Chesed: two gifts staged, "DC 11 → 8 (2 gifts)", roll 2: `2 + 8 + 0 = 10 vs 8`, Pass, Continue. | `g2-04-chesed-gift-staged.png`, `g2-05-chesed-two-gifts.png` ✓, `g2-06-chesed-result.png` ✓ |
| #369 card art replaced | PR #372 | **Fixed.** The Pam-A scans show in the hand, the gift picker, `/demo/cards` and the Codex, all 22, same frame and tint. | `arcana-13-desktop.png`, `pt-10-hand-hover.png` |
| #346 Hod Word-Match / Yesod Dream-Peek have no UI | — | **Open, still reproduces.** Both Twist banners promise a mechanic with no control. | `pt-12-encounter-yesod-prep.png` ✓, `pt-25-hod-prep.png`, `m-01-encounter-yesod-prep.png` ✓ |
| #347 setback strands the player | — | **Open, known, in flight.** Not hit (no setback accepted). | |
| #348 token at Yesod hidden behind Malkuth | — | **Open, still reproduces**, on mobile too. | `pt-16-p1-at-yesod.png`, `m-03-play.png` ✓ |
| #349 Kether arrival gives no feedback | — | **Open, still reproduces.** Games 1 and 3: 0.6–0.8 s after the step the screen is the other player's turn. No arrival beat, no warning before the step. | `pt-36-kether-arrival-600ms.png`, `g3-04-after-crown-800ms.png` |
| #350 hand size / cap / player-count copy | — | **Open, still reproduces.** Deal is 3, cap is 5; the home and About pages say "Two to four players" while `/play` offers 1–6. | `pt-01-player-count.png`, `home-desktop.png` |
| #351 Meditate copy "in exchange for your move" | — | **Open, still reproduces.** Shown after the player already moved; and a move after Meditate is allowed. | `pt-17-meditate-confirm.png` |
| #352 Soul Door banner reads as a DC raise | — | **Open.** The shortcut-plus-Door banner of the ticket did not come up. Door only reads well ("DC 14 → 12"). New case: at Chesed, after gifts, the header says "DC 8" and the banner still says "DC 13 → 11". | `auto-t11-p1-tiferet-prep.png`, `g2-06-chesed-result.png` ✓ |
| #353 modal overflows with the release picker | — | **Open, still reproduces, worse than filed.** Dialog is 1231 px tall in a 900 px viewport, top at −166 px: title cut off, "Release this card" at y = 898, off screen, page does not scroll. On a phone it overflows with no picker at all (bug 9). | `pt-27-hod-release-picker.png` ✓, `pt-28-hod-release-selected.png` |
| #354 verdict quote rendered twice | — | **Open, still reproduces.** | `pt-14-yesod-react-pass.png` |
| #355 shed-to-cap flow | — | **Open, still reproduces.** Banner says "click ✕", the icon is a bin; End turn still needed after the discard; 6-card fan runs off the left edge. More under bug 3. | `pt-20-auto-stop-1.png`, `pt-21-shed-hover.png` |
| #356 unlimited gifts farm Illumination | — | **Open, still reproduces.** Game 2, turn 20: Player 1 gave three cards to Player 2 in one turn, Illumination 10 → 11 → 12 → 13. The modal is still a list of card names. | `g2-08-gift-modal.png`, `g2-10-after-three-gifts.png` |
| #357 stranded at Malkuth with one deck | — | **Open, seen.** Game 1: Player 2 sat at Malkuth turns 1–3 with no exit card. | seen in game 1, no capture |
| #358 blessing summary shows raw rolls | — | **Open, still reproduces.** Summary: Understanding 11, Strength 8, Harmony 10, Passion 7. In play (Aries): 9, 9, 12, 6. | `pt-05-blessing-summary-p1.png`, `pt-09-play-fresh.png` |
| #359 sign carousel ignores arrow keys unfocused | — | **Open, still reproduces.** ArrowRight on load does nothing; focus is on `<body>` for both players. | `pt-02-sign-picker-p1.png`, `pt-06-sign-picker-p2.png` |

## Per-screen scores

Rubric: `design/ui-review.md` (V visual impact, F fun, T token consistency,
D information density; 1–5). Anchors with no PNG here were scored from the
`pnpm screenshots` run and not committed. Not scored separately: lobby,
encounter pass, encounter fail, `/demo/final-threshold`.

| Screen | V | F | T | D | Notes |
|---|---|---|---|---|---|
| Home (`home-desktop.png`) | 4 | 4 | 5 | 4 | Tree and CTA land. "Two to four players" is wrong (#350). |
| Home, mobile (`m-05-home.png`) | 4 | 4 | 5 | 4 | No overflow at 375 px. |
| About | 3 | 2 | 4 | 4 | Reads as a document; same player-count copy. |
| Sign picker, mobile (`m-07-sign-picker.png`) | 4 | 4 | 4 | 4 | Confirm stays in reach. |
| Blessing ritual (`play-desktop.png`, `pt-04-ritual-mid.png`) | 4 | 4 | 4 | 3 | Avatar and lines are strong; the summary after it is a bare table (#358). |
| Play, mid-game (`play-mid-game-desktop.png`) | 4 | 3 | 4 | 3 | Fan and action bar overlap (bug 2); "Lovingkindness 15" leaves the panel (bug 8); Shells row is too dim to read. |
| Play, mobile (`m-03-play.png` ✓, `m-04-play-hand-tab.png` ✓) | 3 | 2 | 4 | 2 | HUD starts below the fold on the Tree tab (bug 10); the Hand tab is two cards and an empty screen. |
| Encounter (`demo-challenge-soul-door-desktop.png`, `pt-12-encounter-yesod-prep.png` ✓) | 4 | 4 | 5 | 4 | The best in-game screen until a picker opens (#353). |
| Encounter, mobile (`m-01-encounter-yesod-prep.png` ✓) | 4 | 2 | 4 | 1 | Title and Roll are off screen (bug 9). |
| Final Threshold (`g2-20-threshold-open.png`, `g2-22-closure-window.png` ✓) | 2 | 2 | 4 | 2 | A form: text buttons for Sparks, no avatar, lower half of the screen empty. |
| Kether celebration (`g2-23-after-confirm-4000ms.png` ✓) | 4 | 4 | 4 | 5 | Dark, bloom, reveal: the pacing works. |
| Journey summary (`g2-24-journey-summary.png` ✓) | 2 | 2 | 4 | 3 | Stat table and "(silent)" twice; no button (bug 11). |
| 404 (`m-09-404.png`) | 3 | 3 | 4 | 3 | "Off the Tree", with two ways back. |
| Codex | 3 | – | 4 | 4 | Dense and complete. |
| Sefirah detail (Tiferet) | 3 | – | 5 | 3 | |
| Arcanum detail (`arcana-13-desktop.png`) | 4 | – | 4 | 4 | The scan sits well in the frame. |
| Path detail (22) | 3 | – | 4 | 3 | |
| `/demo/ritual` | 4 | 4 | 4 | 3 | |
| `/demo/cards` | 5 | – | 5 | 5 | |
| `/demo/hand` | 4 | – | 4 | 4 | |
| `/demo/meters` | 4 | – | 5 | 4 | |
| `/demo/shell-panel` | 3 | – | 4 | 4 | Dormant icons are near invisible. |
| `/demo/stat-sheet` | 3 | – | 4 | 3 | |
| `/demo/tree` | 4 | – | 5 | 4 | |
| `/demo/icons` | 3 | – | 4 | 3 | |
| `/demo/tokens`, `/tokens` | 3 | – | 5 | 4 | |

## Bug findings

New issues: not in the 2026-10-14 list. "Covered by" names an open ticket
when one exists. No critical findings.

1. **`pnpm screenshots` cannot capture the sign picker.**
   - **Severity:** minor.
   - **Screen:** `play-sign-picker` anchor, all 3 viewports (no PNG).
   - **What's wrong:** `/play` now opens on "How many seekers?"; `awaitSignPicker` in `e2e/screenshots.review.spec.ts:91` waits for `[data-zodiac-sign-picker]` and times out.
   - **Expected:** the spec picks a player count, then captures the sign picker at all 3 viewports: 63 of 63.
   - **Repro:** `pnpm screenshots` → 3 failed, 60 passed.
   - **Covered by:** none found.
   - **Suggested ticket title:** `test(e2e): review spec must pick a player count before the sign picker`.

2. **Hand fan and action bar draw over each other.**
   - **Severity:** significant.
   - **Screen:** play, 1440x900 and the 1280 anchor — `pt-09-play-fresh.png`, `pt-21-shed-hover.png`, `play-mid-game-desktop.png`.
   - **What's wrong:** the fan sits under the action bar at rest (card names show through "PICK A CARD AND A PATH, OR MEDITATE") and over it when raised (the status text is printed across the card faces).
   - **Expected:** the fan and the action bar never share pixels, at rest or raised.
   - **Repro:** start any game at desktop width; hover the hand.
   - **Covered by:** partly #355 (fan overflow); the overlap itself is not ticketed.
   - **Suggested ticket title:** `fix(play): hand fan and action bar overlap at desktop widths`.

3. **Shed-to-cap: the banner hides the board and End turn lies.**
   - **Severity:** significant.
   - **Screen:** play — `pt-20-auto-stop-1.png`, `pt-22-end-turn-while-shed-pending.png`.
   - **What's wrong:** "Shed 1 Card" covers the Malkuth node, a player token and the Shells heading; the status line still says "Pick a card and a path, or Meditate"; End turn is the highlighted button and does nothing when clicked, with no message.
   - **Expected:** the banner sits clear of the Tree, the status line says a discard is owed, and End turn is disabled until it is paid.
   - **Repro:** Meditate to 6 cards, look at the screen, click End turn.
   - **Covered by:** #355 covers icon, copy and the extra click, not these.
   - **Suggested ticket title:** `fix(hand): shed-to-cap banner placement and a disabled End turn while a discard is owed`.

4. **The roll read-outs leave out half the sum.**
   - **Severity:** significant.
   - **Screen:** encounter — `pt-12-encounter-yesod-prep.png` ✓, `pt-31-tiferet-react.png`, `pt-33-tiferet-retry-result.png`; Final Threshold — `g2-21-trial-1.png`.
   - **What's wrong:** prep shows "PROJECTED 11 vs DC 12" for a check that is `d20 + 11 ≥ 12` and cannot fail, so a player burns cards they do not need. In the result state the number is off by one burn: after the first Tiferet roll it shows 13 (stat 7 + one burn = 10), and after the retry it shows 10 (7 + two burns = 13). The Threshold result line has the opposite fault: "rolled 6 vs DC 14 — passed", the d20 alone, which reads as a fail that passed; and the results list is gone once the closure window opens.
   - **Expected:** every read-out shows the whole sum (`d20 + stat + burns` vs DC), prep says when a check cannot fail, and the trial results stay in view.
   - **Repro:** any encounter; at Tiferet stage one burn, fail, retry with a second burn; roll any Kether trial.
   - **Covered by:** partly #360 (the cause of the result-state number; #360 says nothing renders it after the roll, and Projected does). The prep line and the trial line are not ticketed.
   - **Suggested ticket title:** `fix(encounter): Projected and trial result lines must show the whole sum`.

5. **Illumination reads past its maximum.**
   - **Severity:** significant.
   - **Screen:** play meters — `g2-10-after-three-gifts.png` (13 / 15), later "16 / 15", "22 / 15", and 25 at closure (`g2-22-closure-window.png` ✓).
   - **What's wrong:** the meter is labelled "/ 15" and the count goes on to 25; the bar is full from turn 26 of 48. The closure target was 6, so the last 20 turns of the game could not change the result. Gifts are most of it (#356).
   - **Expected:** the read-out stops at its maximum, or the maximum is the number that matters for closure.
   - **Repro:** seed 375, 2 players; gift freely.
   - **Covered by:** cause partly #356 and #18; the read-out is not ticketed.
   - **Suggested ticket title:** `fix(meters): Illumination read-out exceeds its own maximum`.

6. **Using a shortcut path adds no Separation; the rules say it does.**
   - **Severity:** significant (rules and code disagree; the owner picks which is right).
   - **Screen:** play meters, games 1 and 3 — `pt-36-kether-arrival-6000ms.png`.
   - **What's wrong:** `design/mechanics.md:313` lists "Using a shortcut path" under "Separation rises (+1 each)"; § Shortcuts of the same file lists only the +2 for a failed check. For a shortcut, the engine charges Separation only when a check on it fails (`engine/events.ts:104`: 2 instead of 1); the move itself adds nothing. The World to Yesod and The High Priestess to the Crown left Separation at 0.
   - **Expected:** the rules and the engine agree: +1 Separation on a shortcut move, or no such line in `design/mechanics.md`.
   - **Repro:** seed 7, play The World on path 32, pass Yesod: Separation stays 0.
   - **Covered by:** none found.
   - **Suggested ticket title:** `fix(engine): shortcut paths and the +1 Separation rule disagree`.

7. **The journey summary is a dead end.**
   - **Severity:** significant.
   - **Screen:** `g2-24-journey-summary.png` ✓.
   - **What's wrong:** the page has no button and no link. To play again the player must edit the URL or reload. "Reflections" shows "(silent)" for each player, with no way to write one in hot-seat. Understanding's dot is black on the dark panel.
   - **Expected:** "Play again" and "Home" on the summary, and no "(silent)" rows where nobody could write.
   - **Repro:** win a game, Continue past the celebration.
   - **Covered by:** none found.
   - **Suggested ticket title:** `feat(end): journey summary needs "Play again" and "Home", and hides empty Reflections`.

8. **Stat panel: the longest stat name runs past the panel border.**
   - **Severity:** minor.
   - **Screen:** `pt-09-play-fresh.png` ("Lovingkindness 11"), `play-mid-game-desktop.png` ("Lovingkindness 15").
   - **What's wrong:** the value of Lovingkindness is drawn on or past the right border.
   - **Expected:** every stat name and value inside the panel border.
   - **Repro:** any game at 1280–1440 px.
   - **Covered by:** none found.
   - **Suggested ticket title:** `fix(play): stat sheet overflows on the longest stat name`.

9. **Phone: the encounter's title and Roll are off screen.**
   - **Severity:** significant.
   - **Screen:** `m-01-encounter-yesod-prep.png` ✓ (375x667).
   - **What's wrong:** the dialog is 877 px tall, its top at −105 px; the page scrolls 20 px. The title and DC are cut off above and the d20 starts at y = 655, so the one control that matters is out of sight. No release picker is open.
   - **Expected:** title, DC and Roll in view at 375x667, with the dialog scrolling inside the viewport.
   - **Repro:** 375x667, arrive at any check Sefirah.
   - **Covered by:** #353 is the desktop case with the picker; this one needs no picker.
   - **Suggested ticket title:** `fix(encounter): dialog must scroll inside the viewport on a phone`.

10. **Phone: the HUD starts below the fold on the Tree tab.**
    - **Severity:** minor.
    - **Screen:** `m-03-play.png` ✓, `m-04-play-hand-tab.png` ✓.
    - **What's wrong:** the Tree tab is 731 px tall in a 667 px viewport. The strip with the turn owner, the two meters and the Tree/Hand tabs sits at y = 686, so a player who has not scrolled sees no hand, no meters and no tab to reach them.
    - **Expected:** turn owner, meters and the Tree/Hand tabs in view without scrolling.
    - **Repro:** 375x667, start a game.
    - **Covered by:** none found.
    - **Suggested ticket title:** `fix(mobile): play surface must fit the viewport with the HUD in view`.

11. **Path 32 (Malkuth–Yesod) has a 35x16 px mouse target.**
    - **Severity:** minor.
    - **Screen:** play, 1440x900.
    - **What's wrong:** the two nodes and the tokens cover the line; 16 px of it can be clicked, under the 24 px of WCAG 2.5.8. Keyboard works.
    - **Expected:** a target of at least 24x24 px that the nodes and tokens do not cover.
    - **Repro:** seed 7, select The World, try to click the path between Malkuth and Yesod.
    - **Covered by:** none found.
    - **Suggested ticket title:** `fix(tree): short paths need a hit target the tokens do not cover`.

12. **Copy: "1 cards burned, +3 modifier".**
    - **Severity:** minor. **Screen:** `pt-32-tiferet-retry-prep.png` ✓. **What's wrong:** plural with 1. **Expected:** "1 card burned". **Repro:** retry after one burn. **Covered by:** none found.
    - **Suggested ticket title:** `fix(encounter): singular "1 card burned"`.

13. **The retry block counts cards only.**
    - **Severity:** minor. **Screen:** `g2-12-chokmah-retry-prep.png`, `g2-13-chokmah-retry-spark-staged.png` ✓.
    - **What's wrong:** a first retry with nothing burned shows "0 cards burned, +0 modifier"; with one Spark staged it shows "0 cards burned, +5 modifier".
    - **Expected:** the block names Sparks ("1 Spark burned, +5 modifier") and is hidden when nothing was burned.
    - **Repro:** fail a check with no burn, Retry, stage a Spark.
    - **Covered by:** #365 (Sparks in the cumulative line); hiding the block when nothing was burned is not ticketed (left over from #362).
    - **Suggested ticket title:** `fix(encounter): retry summary names Sparks and hides when nothing was burned`.

14. **Tiferet says "burn at least one card" while a Spark burn is also accepted.**
    - **Severity:** minor. **Screen:** `auto-t4-p2-tiferet-prep.png`. **What's wrong:** the copy names cards only. **Expected:** "burn at least one card or Spark". **Repro:** arrive at Tiferet. **Covered by:** none found.
    - **Suggested ticket title:** `fix(encounter): required-burn copy names Sparks where a Spark counts`.

15. **Chesed gift row: "Card 18 → Player 1", and a staged card is offered again.**
    - **Severity:** minor. **Screen:** `g2-04-chesed-gift-staged.png`, `g2-05-chesed-two-gifts.png` ✓.
    - **What's wrong:** the staged gift is named by number, not "The Moon". "Add a gift" then lists The Moon again, and stays on with every card staged. (Staging the same card twice was not tried.)
    - **Expected:** the row reads "The Moon → Player 1"; a staged card is not offered again; "Add a gift" goes away when no card is left.
    - **Repro:** seed 375, turn 19, Chesed: Add a gift, The Moon, Player 1, Add a gift.
    - **Covered by:** none found.
    - **Suggested ticket title:** `fix(encounter): Chesed gift rows name the card and leave staged cards out`.

16. **"Uncleared Sefirah" does not say whose.**
    - **Severity:** minor (docs).
    - **Screen:** encounter at Hod and Tiferet for Player 1 after Player 2 cleared both — `auto-t5-p1-hod-prep.png`, `auto-t11-p1-tiferet-prep.png`.
    - **What's wrong:** clearing is per player by design (`engine/checks.ts:686`, `player.clearedSefirot`), and each player earns the Spark and +1 Illumination. `design/mechanics.md:237` says "When you arrive at an uncleared Sefirah", which reads as shared; the Tree pulses the node once, for whichever player cleared it, and keeps no mark.
    - **Expected:** the rules say "a Sefirah you have not cleared".
    - **Repro:** seed 7; Player 2 clears Hod on turn 4; Player 1 arrives on turn 5.
    - **Covered by:** none found.
    - **Suggested ticket title:** `docs(mechanics): a Sefirah is cleared per player`.

17. **Two grey dots sit on top of the content on every page.**
    - **Severity:** minor.
    - **Screen:** `home-desktop.png`, `play-mid-game-desktop.png`, `arcana-13-desktop.png` (one covers the "Endings" keyword), `m-04-play-hand-tab.png` ✓.
    - **What's wrong:** two flat grey discs, about 14 px, are drawn above text and controls. They look like a layer of the atmosphere that lost its blur or its z-order.
    - **Expected:** no disc above text or controls.
    - **Repro:** open any page.
    - **Covered by:** none found.
    - **Suggested ticket title:** `fix(atmosphere): grey discs render above page content`.

## Feel-and-delight findings

1. **Beat:** first player into Kether. **What was missing:** the player reaches the Crown with no ceremony and then has nothing to do: 8 turns in game 1, 22 in game 2. Nothing warned either player. **What would make it land:** an arrival beat, and a confirm before the step that says "you will wait here; your hand is frozen". **Reference:** #349, `design/final-threshold.md` § 2.1.
2. **Beat:** Confirm closure. **What worked:** dark, then the bloom, then "You gave everything. Kether received." with the eight letters lit: the one moment that feels like an ending. **What would make it land harder:** the line "You gave everything" when no Spark was staged is not true of the game just played; vary it by what the team spent. **Reference:** `docs/motion.md` (glow scale), `design/final-threshold.md`.
3. **Beat:** the Final Threshold itself. **What was missing:** the last test of the game is a card with "Stage Victory", "Stage Beauty" text buttons and a yellow Roll; no avatar, no voice, no Spark icons, and the trial passed on a roll of 6. **What would make it land:** the Spark tokens of `/demo/tokens` in place of the buttons, and the trial's Sefirah avatar. **Reference:** `design/final-threshold.md`, `docs/screens.md`.
4. **Beat:** a check resolves. **What was missing:** the avatar portrait is replaced by a small letter disc in the result state, and the verdict is printed twice; the face that just judged you leaves at the moment of judgment. **What would make it land:** keep the portrait, one verdict line. **Reference:** #354, `docs/screens.md` (encounter).
5. **Beat:** Shells. **What was missing:** icons light up in the Shells panel (one after Yesod, three by turn 5) with no moment and no explanation. **What would make it land:** a short beat when a Shell wakes, naming it and what it does. **Reference:** `design/shells.md`; #378, #385, #386 (open).
6. **Beat:** clearing a Sefirah. **What was missing:** after one short pulse the node on the Tree looks the same as before. **What would make it land:** a lit or ringed node, per player. **Reference:** `docs/motion.md` (glow scale).
7. **Beat:** checks in general. **What was missing:** risk. With `d20 + stat` and stats of 7–17 against DC 12–16, every one of the 16 distinct first rolls in the driver logs passed (game 3 repeats 7 of game 2's), and the two fails seen by hand (Tiferet `11 vs 14`, Chokmah `10 vs 14`) cost one burn each. **What would make it land:** a Projected line that shows the odds, and DCs that leave a real chance to fail; the numbers belong to the balance pass. **Reference:** #18 (balance), `design/mechanics.md`.
8. **Beat:** giving a card. **What was missing:** a gift is the cooperative act of the game and it is a two-click text list that pays +1 Illumination each time; the receiver sees nothing. **What would make it land:** the card art in the modal, which paths it opens for the receiver, and a beat on the receiver's next turn. **Reference:** #356 (card art and opened paths), #314 (transfer animation), `design/mechanics.md` § Gifts.
9. **Beat:** blessing ritual. **What worked:** the per-Sefirah lines ("Initiation is itself a form of belonging…") and "Hasten the rite" are good; the summary after it is a bare table in the top third of an empty screen (`pt-05-blessing-summary-p1.png`). **What would make it land:** show the summary on the avatar's panel, with the blessed values the game will use (#358). **Reference:** `docs/screens.md`.
10. **Beat:** Meditate → 6 cards → shed. **What was missing:** a player with no exit card spends turn after turn drawing and shedding (three turns at Hod in game 1); "Pillar streak severity 1/3" is jargon nobody explains. **What would make it land:** a plain line for the streak ("three moves in a row on one pillar add 1 Separation") and a way out of a hand with no exit card. **Reference:** #357, #355, `design/mechanics.md` § Pillar balance.

## Suggested follow-ups

- **Bug fixes**
  - `fix(encounter): dialog must scroll inside the viewport on a phone` (bug 9; do it with #353).
  - `feat(end): journey summary needs "Play again" and "Home", and hides empty Reflections` (bug 7).
  - `fix(encounter): Projected and trial result lines must show the whole sum` (bug 4; do it with #360).
  - `fix(engine): shortcut paths and the +1 Separation rule disagree` (bug 6; needs the owner's ruling).
  - `fix(meters): Illumination read-out exceeds its own maximum` (bug 5; settle with #356).
  - `fix(play): hand fan and action bar overlap at desktop widths` (bug 2).
  - `fix(hand): shed-to-cap banner placement and a disabled End turn while a discard is owed` (bug 3; or widen #355).
  - `fix(mobile): play surface must fit the viewport with the HUD in view` (bug 10).
  - `fix(tree): short paths need a hit target the tokens do not cover` (bug 11).
  - `fix(play): stat sheet overflows on the longest stat name` (bug 8).
  - `fix(encounter): encounter copy — "1 card burned", Sparks in the retry summary and in the required-burn line` (bugs 12, 13, 14, one ticket; do it with #365).
  - `fix(encounter): Chesed gift rows name the card and leave staged cards out` (bug 15).
  - `fix(atmosphere): grey discs render above page content` (bug 17).
  - `test(e2e): review spec must pick a player count before the sign picker` (bug 1).
  - `docs(mechanics): a Sefirah is cleared per player` (bug 16).
- **Feel and polish**
  - `feat(threshold): Spark tokens and the trial's avatar on the Final Threshold` (feel 3).
  - `feat(tree): show cleared Sefirot on the Tree, per player` (feel 6).
  - `feat(end): celebration line reflects what the team spent` (feel 2).
- **Deferred / out-of-scope**
  - Already ticketed and still open, no new ticket: #346, #348, #349 (add the confirm before the step, feel 1), #350, #351, #352 (add the stale banner at Chesed), #353, #354, #355, #356, #357, #358, #359; #347 and #405 not replayed.
  - #376 cannot be replayed by hand; a seeded e2e fixture would be the way to see the `stranded` loss screen, together with #405.
  - Feel 8: no new ticket. #356 already asks for card art and opened paths; add the receiver's next-turn beat to it (#314 covers the transfer animation).
  - A turn cannot be passed: with no move made there is no End turn, only Meditate. Seen once (game 3, Player 2). Already in the scope of #357.
  - Balance (feel 7) belongs to #18.

Total: 18 proposed tickets (15 bugs, 3 polish). The 5 deferred notes add no ticket.
