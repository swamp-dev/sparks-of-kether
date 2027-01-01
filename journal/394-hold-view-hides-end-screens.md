# Journal — #394: Hot-seat game cannot end after Confirm closure

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2026-12-31T18:50:00-05:00 — push 1: fix, tests, e2e end-screen test enabled

**Pushed:**

- `components/game/PlayScreen.tsx`: the pre-ritual hold view now applies
  only while `checkEndgame` reports `ongoing`. After Confirm closure the
  phase is `end` and every player is still at Kether, so `isKetherHeld`
  stays true; the hold view used to win over the celebration and the loss
  screen. `isKetherHeld` is unchanged (turn rotation uses it).
- `PlayScreen.kether.test.tsx`: post-closure states (won, Illumination-gap
  loss, Separation overflow), the same after the auto-advance timer fires,
  and the hold view for an early arrival while the game is ongoing.
- `e2e/full-playthrough.spec.ts`: the `test.fixme` is gone; seed 375 plays
  to the celebration and the journey summary. The closure-only test and
  the driver's `until: 'closure'` option are deleted with it.

**Why:** #394 — no hot-seat game could reach an end screen.

**Notes:**

- First code review (on `62ce803`): ship, two minors, both fixed here. The
  useful one: a gate on `turn.phase !== 'end'` passed the first-render
  tests, because the auto-advance timer moves the phase to `move` 1.5 s
  after closure and the hold view would come back. The timer tests fail
  under that gate (checked by swapping the condition).
- The auto-advance timer still fires `endTurn` on a finished game. It
  changes nothing visible in hot-seat; filed as #403.
- `mv` and `rm` are aliased to prompt in this shell: the `/start-ticket`
  snapshot block needs `command mv -f`.

**Commit(s):** `a58f684..71f08f6`, plus this entry.

## 2026-12-31T19:17:20-05:00 — push 2: fixture fix for a hosted-CI failure

**Pushed:** the hold-view test's deck now holds every arcanum.

**Why:** hosted CI on push 1 failed in verify: "keeps the hold view for a
player at Kether while the game is ongoing" found no hold view. Hosted CI
tests the merge with `main`, and #402 (for #376) landed there after this
branch was cut: a game is now lost as stranded when a climber cannot
reach Kether with the cards outside the held hands. The fixture had one
card in the deck, so the merged code saw a lost game. Local CI runs the
branch head, which lacked #402, and passed.

**Notes:**

- The fix is in the test only. After closure every player is at Kether,
  so the new stranded check cannot fire on a finished game.
- Checked on a trial merge with `main` (`git merge --no-commit`, then
  `--abort`): the `PlayScreen.kether` and `endgame` tests pass.
- Do not wrap a trial merge in `git stash` / `git stash pop` with a clean
  tree: the stash list is shared across worktrees, and the pop applied
  another branch's stash. `git merge --abort` undid it; that stash entry
  is intact.
- A local gate on the branch head cannot see a change on `main`. When
  `main` has moved, run the touched tests on a trial merge before pushing.

**Commit(s):** `57b81f5`, plus this entry.
