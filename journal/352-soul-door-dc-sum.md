# Journal — #352: Soul Door banner reads as if the Door raised the DC

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T07:50:53-05:00 — push 1: the DC as a sum

**Pushed:** `lib/dc-breakdown.ts` (`dcSum`, `dcHeadline`) and its tests. `EncounterScreen` and the demo `ChallengeModal` build one list of DC adjustments and give it to both the header and the Soul Door banner. Shortcut plus Door now reads "DC 14 + 3 (shortcut) − 2 (Soul Door) = 15"; the Door alone keeps "DC 14 → 12". `design/soul-doors.md` § 6 and `design/mechanics.md` carry the new copy.
**Why:** draft 1. The arrow from 14 to 15 made the Door look like a penalty. The shared list also fixes the stale banner of the 2027-01-02 playtest: at Chesed after gifts the header said "DC 8" over a banner still at "DC 13 → 11".
**Notes:** The ticket also names the Tiferet balance, Netzach retry and Shell +2 tilts. They are not in the sum, because the screen never applies them: it rolls with the shortcut and the Door only, and `resolveChallenge` folds those three only when it makes the roll itself ("engine path only" in `engine/checks.ts`). So in play those tilts do not reach the roll at all. That is a gap between the engine and the screen, larger than this ticket; it is written up in a comment on #352. `rolledGiftReduction` state became `rolledGiftCount`, so the label can say "gift" or "gifts". Review (ship, two minors, both fixed before the push): the shown DC now comes from the adjustment list through `dcTotal`, so the number and its text cannot drift apart. The reviewer also found the gap is wider than the DC tilts: roll-side bonuses the engine folds at resolve are dropped the same way when the screen supplies the outcome.
**Commit(s):** `5c537a6..f0b70e1`
