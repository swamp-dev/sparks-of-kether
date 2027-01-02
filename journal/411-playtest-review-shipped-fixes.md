# Journal — #411: Playtest: replay the game, review shipped fixes, note new issues

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T01:45:00-05:00 — push 1: findings document

**Pushed:** `docs/playtest/2027-01-02/README.md` with 12 captures: the
review of the fixes shipped since the 2026-10-14 playtest, 17 new bugs,
10 feel findings and 18 proposed tickets. No game code.
**Why:** the deliverable of #411.
**Notes:**

- Three sessions worked this ticket (two context rotations). The play ran
  on `a64648e`; `main` gained #413 (test-only) before the push.
- The playtest made 81 PNGs, 41 MB. Only the 12 a finding needs are
  committed (4.9 MB); the two draft commits that held all of them were
  never pushed and were replaced by one commit. Full-page captures at
  1440x900 are 400–950 KB each and the machine has no PNG optimiser
  (`pngquant`, `oxipng`, `convert` and `sharp` are all missing), so decide
  which captures to keep before the first commit.
- `pnpm screenshots` fails its `play-sign-picker` anchor at all three
  viewports: `/play` opens on the player count now (bug 1 in the README).
- #376 cannot be reproduced by hand: the Crown card a player arrives on is
  in the discard pile, which `canReachKether` counts. Seeing the `stranded`
  loss screen needs a seeded fixture.
- Seed 375 with two players reaches a win in 48 turns; seed 7 puts The
  World in Player 1's opening hand (path 32).
- The main checkout's `node_modules` is broken; run `pnpm install` in the
  worktree.

**Commit(s):** `b6be157`, `c1143e3` (review fixes)
