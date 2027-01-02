# Journal — #351: Meditate confirmation copy names the wrong cost

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T10:41:27-05:00 — push 1: dialog copy and its test

**Pushed:** `MeditateConfirmDialog` now reads "Draw up to 2 cards. You can
only Meditate once per turn, and if you end the turn over 5 cards you'll
have to discard down. This cannot be undone." The numbers come from
`MEDITATE_DRAW` and `HAND_CAP`. The dialog is now `aria-describedby` that
text. Two component tests pin the copy and the description.
**Why:** draft 1. The old copy said the draw cost the move; since
#297/#298 it does not.
**Notes:** Kept the confirmation step: the draw is once per turn and
cannot be undone, and removing the dialog would touch five e2e specs.
No visual-regression baseline shows the dialog. `design/mechanics.md`
§ Drawing still says cap 6 and starting hand 4 while `engine/setup.ts`
has 5 and 3; not fixed here. The post-Meditate banner hard-codes "You
drew 2 cards"; not fixed here.
**Review:** code-reviewer, ship on `5b9fb27`, two minors, both fixed in
this push: the screen reader did not announce the cost text, and no
test pinned "cannot be undone".
**Commit(s):** `f0fe1cd..HEAD` of this push
