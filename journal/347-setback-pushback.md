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
