# Journal — #353: Encounter modal overflows the viewport when the release picker opens

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T04:17:03-05:00 — push 1: dialog fits the viewport, picker baseline

**Pushed:** `EncounterScreen` pins its header and scrolls its body inside the dialog; the overlay caps the dialog to the viewport height (`components/game/encounter-modal.ts`, shared by `PlayScreen` and a new `/demo/challenge?modal=1` variant). The release picker scrolls itself into view when it opens and when a card is selected. New e2e spec at 1366×768, 1440×900 and 375×667; three `demo-challenge-picker` baselines.
**Why:** draft 1. The dialog was 1231 px tall in a 900 px viewport with the picker open: title cut off, "Release this card" off screen (playtest 2027-01-02, also bug 9 on a phone).
**Notes:** The overlay was `flex items-center` with `overflow-auto`: a centred child taller than its container loses its top, and no scrollbar reaches it. Capping the dialog height is the fix; the overlay no longer scrolls. jsdom has no `scrollIntoView`, so `test/setup.ts` now stubs it. Prettier re-indented the dialog body (one new wrapper), so the `EncounterScreen.tsx` diff looks larger than it is: read it with `git diff -w`. Not done: the ticket's alternative flow (pick the card when pressing "+"), a compact picker (five cards still clip at the picker's sides, as before), and a pinned Roll on a phone.
**Commit(s):** `7c7e86d..1d41648`

## 2027-01-02T04:48:13-05:00 — push 1 (continued): review round 1 fixes, pinned action footer

**Pushed:** The primary actions leave the scrolling body: `PrepActions` (Roll / Cancel) and `ReactActions` (Continue, or Retry / Accept) sit in a pinned footer below `[data-encounter-body]`. The confirm row is the scroll target once a card is selected, and each sub-phase starts at the top of the body. The e2e spec asserts with `toBeInViewport({ ratio: 1 })` and covers Roll and Cancel at open and the react action after the roll. The three `demo-challenge-picker` baselines are regenerated.
**Why:** review round 1 on `cea4d66` (verdict fix): with the body scrolling, Roll and Cancel were below the fold at open at 1366×768 and 375×667, and Continue / Retry / Accept after the roll. Entry 1 went in before anything was pushed, so this entry belongs to the same first push.
**Notes:** Entry 1's "not done: a pinned Roll on a phone" no longer holds: the footer pins it at every size. A `sticky` row was not enough, because it only sticks while its panel is in view. `boundingBox` against the viewport cannot see clipping by a scroll region; `toBeInViewport` can. The footer stays rendered with the picker open (Roll frozen), because the #344 tests require Roll to stay rendered. With `scroll-mb-2` on the confirm row the picker's bottom border hid behind the footer; `scroll-mb-5` shows the whole frame. Only the three picker baselines changed; the `demo-challenge` ones are not in the overlay and compare clean.
**Commit(s):** `e19e6c1..72239bc`
