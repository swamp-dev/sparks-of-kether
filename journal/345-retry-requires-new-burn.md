# Journal — #345: fix(encounter): failed challenge can be re-rolled for free ("Burn another card to retry" burns nothing)

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2026-10-19T12:38:56-04:00 — push 1: draft

**Pushed:** failing reducer tests; reducer gates (`retry-requires-new-burn` at prep-confirm, `retry-nothing-to-burn` at react-retry); EncounterScreen Roll gate + callout, Retry hidden when nothing burnable, "Burn a card to retry" label; mechanics.md clarification.
**Why:** draft 1 — closes the free re-roll loop from the 2026-10-14 playtest.
**Notes:** the gate keys on the live partition (`partitionPendingBurns`) so burns consumed by the failed attempt keep their bonus but don't buy another roll. Eleven existing fixtures retried with an empty hand or re-confirmed with no new burn (envelope lifecycle, Yesod, Chokmah, room-actions, multiplayer-flow, three per-Sefirah gate tests, two voice tests) — each got a card to burn or a staged burn before the second confirm. `isRetry` now also reads `retryCount` / prior spark burns, which is what #362 asks for.
**Commit(s):** `6fac73e..d727087`

## 2026-12-31T13:41:24-05:00 — push 2: takeover, format fix, duplicate-arcana gap

**Pushed:** prettier reflow of two test files (the hosted Format check failure on `c67338e`); merge of `origin/main` (`cc9fdf6`, e2e runner pin from #381); `encounter.paidCardBurns` so the retry gate, staging and unstaging tell a paid burn from its unpaid twin; tests for that, for the wire-level rejection and for the "Burn another card to retry" label.
**Why:** a new worker session took over the stale claim (the first session died on 2026-10-19) and finished PR #368. The fresh review found that in 3–6 player games (2–3 decks) a hand can hold two copies of one arcanum; "still in hand" then no longer means "not yet paid", so a retry confirmed with nothing new staged and silently consumed the twin.
**Notes:** local e2e is not trustworthy when two sessions run it at once: `playwright.config.ts` reuses any server on `localhost:3000` outside CI mode, so a run can test another worktree's dev server. Three e2e runs failed that way (plus 30 s timeouts at load average 17+). `CI=1 pnpm e2e` starts its own server and refuses a taken port; use that for evidence. `pnpm ci:local` does not run `format:check` or `voice:check-drift`, and its path filter can skip jobs (`SKIP_PATH_FILTER=1` runs all). Fixtures that build a challenge state by hand need `encounter` set, or the retry gate stays inert. Deferred, no ticket: `isRetry` in the UI is wider than the reducer; `retry-nothing-to-burn` ignores ally Sparks; the demo page takes `canRetry` from a hardcoded context; a game saved before this fix in retried prep with nothing to burn has no legal confirm.
**Commit(s):** `a07ab28..2b0fd6d`
