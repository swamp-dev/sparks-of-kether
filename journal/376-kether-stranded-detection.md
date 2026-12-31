# Journal — #376: Held player's frozen hand at Kether can deadlock the game

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2026-12-31T18:01:24-05:00 — push 1: stranded detection behind a frozen hand

**Pushed:** `canReachKether` ignores Kether-held hands; `checkEndgame` returns `stranded` when a player is held and a climber cannot reach Kether with the cards in play. Gifts (`gift-turn`, `gift-turn-accept-over-cap`, Chesed `gift-card`, Chesed Grace) and the Kether Unity draw no longer put cards into a held hand. The stranded condition is in `design/final-threshold.md` § 2.1. The #374 expected-failure seed list is gone; the nine seeds now assert a stranded loss.
**Why:** draft 1. Owner's decision on the ticket: keep the freeze, detection only.
**Notes:**
- The reachability check runs only while a player is held. Cards never leave play except into a held hand (every play, burn and discard goes to the discard pile, which recycles), so without a held player the check could only fire on sparse test fixtures. Two older fixtures in `engine/__tests__/endgame.test.ts` put a climber's only route in a held hand and were updated.
- No reducer change for the loss itself: `checkEndgame` stays the single source of game end (§ 3.4). The reducer test moves a player into Kether and asserts `checkEndgame` on the resulting state.
- A held recipient is rejected with the existing `gift-invalid-recipient`, so no new rejection kind reaches the UI. The gift pickers may still list a held player; that is UI work for #349.
- `engine/endgame.ts` now imports `isKetherHeld` from `engine/kether.ts`, which already imports constants from `endgame.ts`. Both sides use the imports inside functions only, so the cycle is safe at load.
- `SIM_SEEDS=1500 pnpm sim`: 0 stalls in 12,000 games; 7 two-player games end stranded, exactly the former deadlock seeds at or below 1500.
- Under load (load average 28) `scripts/music/__tests__/synth.test.ts` timed out once in the full suite and passed alone. Not from this diff.
**Commit(s):** `fc26935..53ec9de`
