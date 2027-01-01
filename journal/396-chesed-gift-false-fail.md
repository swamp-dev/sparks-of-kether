# Journal — #396: Chesed with a gift shows Fail for a roll the engine passed

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2026-12-31T19:48:09-05:00 — push 1: the dialog shows the engine's outcome

**Pushed:** `EncounterScreen.doRoll` keeps the outcome the confirm returns
(`submitChallenge` / `prepConfirm`), not its own pre-roll, and the result
line shows the DC reduced by the staged gifts. New
`EncounterScreen.chesed.test.tsx` (6 tests). The Chesed filter and its
header note are gone from `e2e/full-playthrough.spec.ts`.
**Why:** at Chesed with a gift staged the engine passes every roll, but the
dialog showed Fail, a Retry the reducer refused and an Accept setback.
**Notes:** The ticket's Scope says the pre-roll should carry
`chesedGiftDcReduction`. It does not: `prep-confirm` never forwards that
modifier to `resolveChallenge`, so the engine would take the reduced DC for
the unmodified one and hand the overflow bonus (+1 Illumination) to a roll
that only passes the reduced DC. The pre-roll stays on the unreduced DC and
only the displayed DC is lowered. Reproduced before the fix, through
`useTurn`: Accept setback on a won Chesed encounter adds +1 Separation
(the `accept-setback` arm has no `lastOutcome.pass` guard); details on
the ticket. The guard is out of scope here.
First review round (not ship): with a Soul Door open at Chesed the gift
preview started from the base DC and disagreed with the result line. The
preview now starts from the DC the roll faces, and after the roll the header
and the stat readout show the gift-reduced DC too.
A pass with a total below the DC (Chesed's forced pass) now carries a
one-line reason under the result, a minor from the same review.
**Commit(s):** `24e66d0..HEAD` of the first push
