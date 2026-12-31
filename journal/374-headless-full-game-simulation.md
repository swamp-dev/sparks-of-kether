# Journal — #374: Headless full-game simulation in CI

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2026-12-31T15:20:00-05:00 — push 1: seeded bot, runner, `pnpm sim`

**Pushed:** `lib/__tests__/simulation.test.ts` plus the bot and runner in `lib/__tests__/test-helpers/`, `scripts/sim.ts` (`pnpm sim`), one CLAUDE.md line.
**Why:** draft 1, after one code-review round (3 significant findings fixed: bot gifted into Kether-held hands; only 3 of 9 deadlock seeds listed; expected failures passed on any error).
**Notes:**
- A naive bot stalls in 20–45% of multiplayer games by hoarding cards or waiting for a card frozen in a held hand. The bot must plan over the cards still in play (deck, discard, non-held hands). After that, every stall is the #376 position: 9 of 6,000 two-player games, none at 1, 3 or 4 players.
- `applyMove` stamps Kether arrivals with `Date.now()` and the Final Threshold orders its trial by them, so the runner swaps in a counter for the length of a game. An engine fix (pass a clock through `turnReducer`) is out of scope here.
- `pnpm test -- simulation` runs the whole suite under pnpm 10 (the `--` is passed through); `pnpm test simulation` filters.
- First local `next build` failed on a Google Fonts fetch; the re-run passed unchanged.
**Commit(s):** `cb015da..HEAD`
