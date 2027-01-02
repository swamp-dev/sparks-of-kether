# Journal — #397: demo-challenge visual baseline races the framing-line timer

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T00:38:15-05:00 — push 1: framing-line wait + settled mobile baseline

**Pushed:** `e2e/visual-regression.spec.ts` gives the `demo-challenge` route a `setup` (`waitForFramingLine`) that waits for `[data-encounter-prep-stage][data-framing-complete="true"]` and for zero `[data-dialogue-line]` before the capture. The mobile baseline `demo-challenge-mobile-chromium-linux.png` is regenerated (375x1210 → 375x1059).
**Why:** the framing `DialogueLine` is removed by a `setTimeout` in `RevealLine` about 840 ms after mount; `networkidle` and `animations: 'disabled'` do not wait for it, so the capture could land on either side of the collapse.
**Notes:**
- The race did not reproduce on this host before the fix: 30/30 passed at `--repeat-each=10 --retries=0`. It was stable for the wrong reason. Desktop and tablet baselines held the settled page, and their captures landed after the timer. The mobile baseline held the transient page (framing line still visible), and its capture landed before the timer. With the wait alone, mobile failed 10/10 (expected 375x1210, received 375x1059).
- The ticket said "no baseline changes". The owner accepted regenerating that one mobile PNG (option A on the ticket). No other baseline changed.
- After both commits: 30/30 at `pnpm e2e:ci visual-regression -g demo-challenge --repeat-each=10 --retries=0`.
- Audit of the other baselined routes: none settles on a mount-time JS timer. `play-mid-game` passes through the ritual's hasten timer, but the walker waits on the Continue button that the timer reveals; `TurnBanner` skips the initial mount; the `Hand` hide timer needs a hover and the walker parks the pointer. The `demo-ritual` timers start on a click. `KetherCelebration`, `ChallengeModal`, presence and room timers are on no baselined route.
- Use `--retries=0` when checking a flake: `pnpm e2e:ci` sets `CI=1`, which gives one retry.
**Commit(s):** `c0594e1..e3c694a`
