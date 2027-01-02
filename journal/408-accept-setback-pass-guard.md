# Journal — #408: Refuse accept-setback on an encounter that passed

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T06:39:17-05:00 — push 1: pin the refusal, test only

**Pushed:** the refusal test in `lib/__tests__/turn-machine.test.ts` renamed to the name #408 asks for, now also asserting that Separation, position and the discard pile are untouched. Plus one room-level test in `lib/__tests__/room-actions.test.ts`: `applyClientAction` refuses the same action with `accept-setback-on-pass` and adds no Separation.
**Why:** the ticket's premise was stale. The guard (`accept-setback-on-pass`) and the replaced "teardown is idempotent" test landed with #347 in PR #429 before this ticket started. What was left was the named acceptance test and the "leaves Separation unchanged" assertion.
**Notes:** no reducer change, so no red step. Checked the test instead by deleting the guard locally: it fails with `expected true to be false`, then passes again with the guard restored. A refusal returns no next state, so "unchanged" is asserted on the state object handed to the reducer.
**Review:** code-reviewer said ship on the first commit and noted that no test covered the refusal through the room dispatcher; the second test closes that.
**Commit(s):** `b339ddd`, `9897a72`
