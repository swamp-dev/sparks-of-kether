# Journal — #349: Kether arrival gives no feedback in hot-seat

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T02:40:59-05:00 — push 1: arrival overlay, waiting line, hold view by local seat

**Pushed:**

- `lib/kether-hold.ts`: read-only helpers over `isKetherHeld` (who waits,
  the waiting line, arrival diff, gift recipients, stranded loss copy).
- `KetherArrivalBanner`: hot-seat overlay shown when a player steps into
  the hold; the next player's `TurnBanner` waits until it is dismissed.
- `PlayScreen`: hold view routed by the viewer's seat, waiting line beside
  the turn indicator (and in `MobileHud`), Gift button disabled when every
  ally is held, stranded loss copy names the frozen hand.
- `usePeerEvents` / `GameEventToast`: a `kether-arrival` peer event.
- `EncounterScreen`: the Chesed gift picker leaves out held allies.
- `e2e/helpers/playthrough.ts`: the bot dismisses the arrival overlay.

**Why:** the first player into Kether vanished from rotation with nothing
on screen. The hold branch keyed on the active seat, which rotation never
gives to a held player, so it was dead code outside the demo route.

**Notes:**

- The engine rotates the seat inside the same `move` reduction, so the
  arrival is only observable as a diff between two snapshots. The effect in
  `PlayScreen` keeps a previous-state ref for that.
- The overlay does not auto-dismiss (unlike `TurnBanner`): it is a device
  handoff. Any e2e that walks a player into Kether must click
  `[data-action="kether-arrival-continue"]`.
- `ac-parse` found no criteria: the ticket heading is "Acceptance", not
  "Acceptance criteria". No AC snapshot was frozen.
- Left out on purpose: a confirm before the step into Kether (playtest
  2027-01-02, feel 1). It gates the move flow; the ticket asks for feedback
  on arrival.

**Commit(s):** `745cc01..5af4fa6`

## 2027-01-02T02:48:40-05:00 — push 1 (continued): review round 1 fixes

**Pushed:** (same push as the entry above; nothing had been pushed when the
review came back)

- The hold view keeps the settings cog (sound, Leave) and the peer toasts
  beside it. Before, a held player in a room had no way to leave.
- The Chesed picker no longer says allies wait at the Crown in a solo
  game; solo keeps its old behaviour.
- The stranded loss copy names only held players who still hold cards.
- The arrival overlay keeps Tab on its one button.
- `usePeerEvents`: comment and ordering tidy-up for the `kether-arrival`
  event.
- Tests for each of the above, written first (`1481d76`).

**Why:** `code-reviewer` round 1 on `6cc4e09` returned **fix** with two
significant findings (the first two bullets) and a few minors.

**Notes:**

- The session rotated between the fix and this entry. The first reviewer
  is not reachable from the new session, so round 2 is a new reviewer on
  the whole diff.
- Deferred, in the PR body: focus returns to `body` after the overlay
  closes; no test that `PlayScreen` passes `crownWaiting` to the mobile
  surface; live rooms cannot show the hold view or the arrival toast until
  #373 sends `move` to the server.

**Commit(s):** `1481d76..ee0bfdb`
