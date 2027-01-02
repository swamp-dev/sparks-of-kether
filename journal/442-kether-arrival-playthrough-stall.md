# Journal — #442: e2e full playthrough (seed 375) stalls at the Kether arrival

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T09:12:19-05:00 — push 1: driver waits for the arrival screen

**Pushed:** `e2e/helpers/playthrough.ts`: a step into Kether counts as
landed only when the screen that follows it is up (the arrival banner, or
the ritual for the last player), not when the token shows at the Crown.
**Why:** the seed 375 playthrough stalled now and then at the Kether
arrival (#442).
**Notes:**

- Cause: the token reaches the Crown one render before the arrival banner,
  which an effect in `PlayScreen.tsx` sets from the state diff. A DOM probe
  saw that in-between state on every run, for 16 to 55 ms. A driver read
  inside it shows the next player's surface; the driver then clicks
  Meditate under a banner that covers the screen and never dismisses
  itself, and the click sits out its 15 s timeout.
- Slowing React's scheduler (a delayed `MessagePort.postMessage`) and
  `requestAnimationFrame` did not widen the window. What reproduced the
  stall on the first attempt, twice out of two, was serving the driver's
  reader a clone of the in-window DOM for 300 ms. The harness is a patch
  in the PR body, not in the tree: it feeds the reader a stale snapshot,
  which is not code to keep in the helper.
- `e2e/` is outside the vitest run, so the driver has no unit tests; the
  check is the spec itself. `pnpm e2e:ci full-playthrough --repeat-each 20
  --retries 0`: 20 passed in 7.7 min.
- The container passes no `PLAYTHROUGH_*` variable through
  (`scripts/e2e-container.sh`), so `PLAYTHROUGH_SEED` only works with the
  host's `pnpm e2e`. Not changed here.
- The turn banner has the same one-render delay but dismisses itself, so a
  click waits through it instead of stalling.
- `git stash` in a worktree shares the stash list with every other
  worktree: two older entries from other branches sit there. Do not
  `stash pop` without checking which entry is on top.

- Review (code-reviewer, on `ca7dc21`): ship, three minors. Fixed here:
  the comment said the ritual also lags the token (it does not; only the
  banner does), and a missing banner would have been reported as "the
  token is not at kether" although it is. The third asks for the
  reproduction command in the PR body.

**Commit(s):** `bd4b0aa..HEAD` of this push
