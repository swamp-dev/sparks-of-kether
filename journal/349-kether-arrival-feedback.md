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
