# Journal — #375: Seeded hot-seat playthrough from setup to the Kether end screen

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2026-12-31T16:10:36-05:00 — push 1: the playthrough spec, end screen blocked by #394

**Pushed:** `e2e/full-playthrough.spec.ts` and its driver `e2e/helpers/playthrough.ts`. The driver reads game facts from the DOM (whose turn, position, hand, encounter step, ritual step) and picks each click; it plays `/play?seed=375` with two hot-seat players from setup to Confirm closure in 29 turns, under 20 s of play.
**Why:** #375 — nobody had proof that a game can be finished through the UI.
**Notes:**
- It cannot be finished. After Confirm closure `PlayScreen` shows the pre-ritual hold view, because it tests `isKetherHeld` before `endgame.status`; the celebration, the summary and the loss screen are unreachable. Filed as #394. The end-screen test is `test.fixme` naming it; with a one-line local patch (not committed) that test passes and seed 375 wins.
- Second bug, passable: at Chesed with a gift staged the dialog shows Fail for a roll the engine passed, and Retry is refused without a word (`react-retry-on-pass`). Filed as #396. The driver notes a refused retry, takes Accept setback and reports the count in the `playthrough` annotation.
- A move does not end a turn (#298): the driver keeps moving while a held card brings the player closer, which is why the game is 29 turns and not 57.
- A sim seed is not a UI seed: `/play` draws the ritual stats from `seed + i` and the encounter draws verdict lines from the play RNG, so `pnpm sim` results do not predict a `/play?seed=N` game. Pick seeds by running the spec with `PLAYTHROUGH_SEED=N`.
- Cards and paths are played by keyboard (Enter on the button). A mouse click on the centre of a fanned card is intercepted by its neighbour for every card but the leftmost.
- Two reviews hardened what the live test refuses to pass over: a Retry that does nothing anywhere but Chesed, a path the Tree offers and the game refuses, a move that changes the screen without bringing the token to its target, a page error at any point, and a trial count other than one per player.
- The branch merges `main` (#395) before the push, so the local e2e evidence is the container run (`pnpm e2e:ci`). On the host, `visual-regression` `demo-challenge` failed on desktop and tablet for a reason outside this diff: the Avatar speech block goes away on a `setTimeout` (`components/game/encounter/RevealLine.tsx` fires `onComplete` from one), which `animations: 'disabled'` does not stop, so the page height flips between two screenshots.
- A stall writes `stall.png` to the test's output folder and attaches the last 25 driver steps to the report; read those before the screenshot.
- The first `/play` request on a cold dev server took over 15 s here, so navigation has its own 120 s budget.
**Commit(s):** `b55ec0f`..HEAD
