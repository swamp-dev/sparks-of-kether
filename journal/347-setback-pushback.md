# Journal — #347: Accepted setback strands the player on the uncleared Sefirah

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T00:51:36-05:00 — push 1: push-back on every setback, path card returned (option C)

**Pushed:**
- `acceptSetback` and `acceptHoardingSetback` share `pushBackAfterSetback` (`engine/checks.ts`): every accepted setback pushes the player back along `lastArrivalPathNumber`. The `shortcut` flag decides +2 vs +1 Separation only.
- Retry next turn: the Sefirah left is recorded in `GameState.setbackSefirotThisTurn`; `canTravelPath` rejects a move back onto it (`setback-retry-next-turn`), `adjacentPaths` hides the path, `endTurn` clears the record.
- Path card (owner chose option C on 2027-01-02): a non-shortcut setback takes the travelled card out of the discard pile into `PlayerState.setbackCards`; `endTurn` returns it to hand. A shortcut setback keeps it discarded. The end-of-turn hand-cap check counts the set-aside cards (`handSizeAtTurnEnd`).
- `design/mechanics.md` § On failure and § Shortcuts state the rule.

**Why:** the engine pushed back on shortcut failures only, so a normal failure left the player on an uncleared Sefirah with no way to re-enter its challenge.

**Notes:**
- The card is held outside hand and discard for the rest of the turn. That makes "not playable until next turn" true for travel, burns and gifts without a lock on each of those paths. Nothing in the UI shows the held card during that turn.
- Hot-seat `accept-setback` returns to the `move` phase, which has no once-per-turn limit; the retry guard is what stops a second attempt with a duplicate card.
- The seeded simulation shifts with any rule change. The `stranded` seed list in `lib/__tests__/simulation.test.ts` was re-derived from the same 6,000 two-player games (no stall). Expect to do this again on the next rule change.
- `scripts/music/__tests__/synth.test.ts` (makePrng distribution) timed out twice in full-suite runs under machine load and passes alone. Not touched here.
- `HAND_CAP` is 5 in the engine; mechanics.md § Turn structure says 6. Not in scope.

**Commit(s):** `611afb1..HEAD`

---

## 2027-01-02T01:30:00-05:00 — push 1 (rework): returned card goes to the hand with a this-turn lock

Entry 1 was written before a push that did not happen: review round 1 on `49b16a7` said not ship, so nothing was pushed. This entry describes what the first push carries.

**Pushed:**
- The card a non-shortcut setback returns goes straight to the hand and is listed in `GameState.setbackCardsThisTurn`; `endTurn` clears the list. `PlayerState.setbackCards` and `handSizeAtTurnEnd` are gone.
- `playableHand` / `playableCopies` (`engine/turn.ts`) leave the locked card out. Card burns, gifts and Chesed Grace read them, and so do the rules that ask whether the player has a card to spend: the Gevurah, Tiferet and Binah burn gates, `retry-nothing-to-burn` and the Chesed hoarding mark. The encounter screen counts burnable cards the same way.
- Server `accept-setback` (`lib/room-actions.ts`) runs the reducer arm, then sets phase `end`. The reducer rejects a setback after a passed roll (`accept-setback-on-pass`).
- Under Illusion, `applyMove` keeps the earlier arrival path when the player stays in place.
- `design/mechanics.md` § On failure states the lock.

**Why:** review found that a card held outside hand and discard was invisible to endgame reachability (false `stranded` loss), to a Kether hold and to a mid-turn ritual start, and that the server arm accepted a setback with no failed roll.

**Notes:**
- A lock on the card means every rule that reads `hand` has to decide whether the locked card counts. The first rework missed the burn gates: a player whose only card was the locked one could not confirm prep at Gevurah, Tiferet or Binah. The simulation found it as a rejected `card-burn` on five seeds; the bot read `hand` too.
- Not changed: the Gevurah dearest-card bonus still takes the highest card in the whole hand, so a locked highest card makes the bonus unreachable that turn. The hand view does not mark the locked card, and a gift of it is refused by the engine only.
- Simulation after the change: 6,000 two-player games and 300 seeds each for one, three and four players, both policies, no stall and no rejected action. Stranded seeds: greedy 218, 775, 1050, 1167, 1244, 1280, 2593; explorer 1473, 1498. Greedy seed 1332 (two players) was a win on `main` and is now lost by `illumination-gap`: the greedy bot closes the ritual whatever the margin, and push-backs cost it turns. The 69 one-player greedy `illumination-gap` losses in 300 seeds are the same count on `main`.
- The test "full pass → accept-setback teardown is idempotent" (`lib/__tests__/turn-machine.test.ts`) pinned the old behaviour and now expects the rejection.

**Commit(s):** `611afb1..HEAD`

---

## 2027-01-02T01:53:00-05:00 — push 1 (addendum): the encounter screen shows the engine's pass when Chesed unfolds

**Pushed:**
- `doRoll` in `components/game/EncounterScreen.tsx` sets `pass: true` when a gift is staged at Chesed, as the engine does (unfolding, `engine/checks.ts`). Component test in `components/game/__tests__/EncounterScreen.test.tsx`.

**Why:** the first full `pnpm ci:local` on this branch failed in e2e: `e2e/full-playthrough.spec.ts` (seed 375) stalled on turn 19 at Chesed react. With a gift staged the engine passes the roll whatever the number, but the screen judged the roll on its own arithmetic, showed a fail and offered Accept setback. The new `accept-setback-on-pass` guard rejected that click, and `acceptChallengeSetback` (`lib/use-turn.ts`) drops a rejection without a message, so nothing changed on screen.

**Notes:**
- On `main` the same click went through and applied a Separation tick after a roll the engine had passed. The guard turned that wrong tick into a stall, which is how the playthrough found it.
- Kept the guard and fixed the screen. A relaxed reducer would leave the screen showing "Fail" for a passed roll.
- The playthrough spec passes on the host with the fix (`PLAYWRIGHT_BROWSERS_INSTALLED=1 pnpm e2e full-playthrough --retries=0`).
- Not checked: the screen does not pass `chesedGiftDcReduction` to its pre-roll, so the DC it shows may differ from the engine's. Predates this branch.

**Commit(s):** `b4c046a..aeb2918`

---

## 2027-01-02T02:25:00-05:00 — push 1 (review round 2): the lock holds for Chesed gifts and Inertia

Review round 2 on `0fdfabd` said fix: round-1 findings closed, two new ways to spend the returned card in the turn it is locked.

**Pushed:**
- Staging a Chesed gift (`prep-add-modifier`, `gift-card`, `lib/turn-machine.ts`) now checks the playable hand: rejected with `gift-card-not-in-hand` when the card is locked, not held, or every copy is already promised to a staged gift or an unpaid burn. The gift picker in `EncounterScreen.tsx` shows the playable hand.
- Inertia (`engine/movement.ts`): the second card comes from the playable hand, and `canTravelPath` rejects the move (`inertia-one-card`) when the only other card is the locked one.
- The burns that `submitChallenge` (`lib/use-turn.ts`) and the multiplayer burn stepper synthesise come from the playable hand.
- `design/mechanics.md` § On failure names the Inertia case.

**Why:** a player pushed back from one Sefirah could walk to Chesed in the same turn, give the locked card and take the automatic pass; and the setback that wakes the Shell of Malkuth put the returned card last in hand, exactly where Inertia took its extra card from.

**Notes:**
- The gift arm had no hand check before this branch: any arcanum, held or not, could be staged to make Chesed unfold. The same check closes that.
- Not changed: the card-burn arm does not count staged gifts of the same card, so burn-then-gift of one copy is refused and gift-then-burn is not.
- Simulation sweep after the change (3,000 seeds, one to four players, both policies): no stall, no rejected action; the pinned stranded seeds still strand. The full stranded list was not re-derived.

**Commit(s):** `953c3ff..HEAD`

---

## 2027-01-02T02:45:00-05:00 — push 1 (re-review): the gift picker leaves out cards already staged

The re-review on `f510371` said ship, with two minors. One is done here; the other is deferred and listed in the PR body.

**Pushed:**
- The Chesed gift picker (`components/game/EncounterScreen.tsx`) leaves out a card already staged as a gift, and the staged list stays visible when that empties the picker. Component test added.

**Why:** since the gift arm checks the hand, picking a staged card for a second ally was refused with no message.

**Notes:**
- Deferred: the card-burn arm does not count staged gifts, and the release picker at Roll still offers a gifted card. With one copy, gift then burn consumes the card, drops the transfer and Chesed still passes (predates this branch). Fixing it touches the burn count in `PlayScreen.tsx`, the release picker and `submitChallenge`; more than a follow-up-sized change.
- The `agent-proposed` ticket cap was reached (10 of 10), so deferred minors go in the PR body, not in new tickets.

**Commit(s):** `HEAD`
