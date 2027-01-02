# Journal — #355: Shed-to-cap flow — icon/copy mismatch, extra End-turn click, fan overflow

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T08:36:22-05:00 — push 1: the three fixes, plus the shed status in the action bar

**Pushed:**
- The shed message shows the bin glyph the hand overlays on each card (one shared `DiscardGlyph`).
- Paying the last owed card completes the End turn already pressed (an effect in `PlayScreen`); End turn is disabled while a discard is owed.
- The floating hand is centred on the Tree column (`Hand` `anchor="parent"`). A 7-card fan is inside the viewport at 1440 and 1024 px.
- On desktop the shed status replaces the phase hint in the action bar; mobile keeps the banner.
- New `e2e/shed-to-cap.spec.ts`, `PlayScreen.shedToCap.test.tsx`, `Hand.anchor.test.tsx`; two `play-mid-game` baselines regenerated.

**Why:** #355, and bug 3 of the 2027-01-02 playtest where it touched the same elements.

**Notes:**
- The off-screen card was not a fan-geometry bug. `PlayScreen` passed `max-w-xl` to the hand's fixed wrapper (`inset-x-0`): a capped width with both insets set pins the box to the left edge. Every fan sat bottom-left; only the 7-card one (593 px in a 576 px box) went negative.
- First try centred the fan on the viewport. Screenshots showed a 7-card fan over the Shells panel and the raised fan over the shed banner, so the anchor moved to the Tree column and the status into the action bar.
- `anchor="parent"` relies on the static position of a fixed box with `left`/`right` auto inside a centring flex column. The e2e spec holds it.
- The auto End turn is in the UI, not the reducers: `turn-machine` and `room-actions` both implement `discard`, and the simulation bot sends its own `end-turn` after a shed.
- Seen, not changed: `useTurn.discard` sends no action to the server in multiplayer; Gift card stays enabled while a discard is owed. Both on the ticket.
- Two `next dev` servers in one worktree corrupt `.next` (404 on `/play`). Let Playwright start its own on port 3000; check the port is free first.
- `pnpm e2e <name>` ran the whole suite here; `pnpm exec playwright test e2e/<file>` filters.

**Commit(s):** `c1f73e7..2eaa8d0`

---

## 2027-01-02T08:59:39-05:00 — push 1, addendum: review round 1 before the push

**Pushed:**
- `shed-to-cap` e2e flow runs at 1024 px as well as 1440 px (the action bar must stay one row at both).
- Unit test for the seat-change guard of the auto End turn; checked by removing the guard (the test fails without it).
- The multiplayer unit test is renamed: it proves the client sends `end-turn` again, not that the server honours it.
- `Hand` `className` doc covers `anchor="parent"`.

**Why:** code-reviewer round 1 on `7816dae`: verdict fix, one significant finding and five minors.

**Notes:**
- The significant finding: online, the shed cannot be completed. `useTurn.discard` never reaches the server, so the server still counts the card as owed and ignores the second `end-turn`. This was so before the branch (#373 lists `discard` among the actions never sent). Left to #373; criterion 2 holds in hot-seat only.
- For #373: sending the discard is not enough. The dispatch is fire-and-forget and the events route reads, changes and writes without a lock, so the last `discard` and the auto `end-turn` can race. The reviewer's notes are on #373.
- A test of a guard proves nothing until the guarded call would otherwise go through: the first version of the seat-change test passed with the guard removed, because the fixture's phase made `end-turn` illegal anyway.
- Not added: a test of the mobile banner's copy and glyph.

**Commit(s):** `7816dae..b1de3c9`
