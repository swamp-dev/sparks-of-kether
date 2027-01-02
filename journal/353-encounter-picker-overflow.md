# Journal — #353: Encounter modal overflows the viewport when the release picker opens

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T04:17:03-05:00 — push 1: dialog fits the viewport, picker baseline

**Pushed:** `EncounterScreen` pins its header and scrolls its body inside the dialog; the overlay caps the dialog to the viewport height (`components/game/encounter-modal.ts`, shared by `PlayScreen` and a new `/demo/challenge?modal=1` variant). The release picker scrolls itself into view when it opens and when a card is selected. New e2e spec at 1366×768, 1440×900 and 375×667; three `demo-challenge-picker` baselines.
**Why:** draft 1. The dialog was 1231 px tall in a 900 px viewport with the picker open: title cut off, "Release this card" off screen (playtest 2027-01-02, also bug 9 on a phone).
**Notes:** The overlay was `flex items-center` with `overflow-auto`: a centred child taller than its container loses its top, and no scrollbar reaches it. Capping the dialog height is the fix; the overlay no longer scrolls. jsdom has no `scrollIntoView`, so `test/setup.ts` now stubs it. Prettier re-indented the dialog body (one new wrapper), so the `EncounterScreen.tsx` diff looks larger than it is: read it with `git diff -w`. Not done: the ticket's alternative flow (pick the card when pressing "+"), a compact picker (five cards still clip at the picker's sides, as before), and a pinned Roll on a phone.
**Commit(s):** `7c7e86d..1d41648`
