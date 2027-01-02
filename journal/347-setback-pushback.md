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
