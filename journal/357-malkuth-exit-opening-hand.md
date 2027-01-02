# Journal — #357: a player can be stranded at Malkuth with one deck

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T09:51:23-05:00 — push 1: exit guarantee in the deal, End turn always open

**Pushed:** `initializeGame` gives every opening hand a Malkuth exit (18, 20 or 21) by a swap that draws nothing from the RNG. `end-turn` is accepted from a fresh `move` phase in the reducer and the room-action dispatcher (the #522 guard and its rejection variant are removed), and PlayScreen shows End turn for the whole of `move`. Playthrough tests, `design/mechanics.md`, three `play-mid-game` visual baselines.
**Why:** the owner chose options (a) and (c) on the ticket.
**Notes:** The deal changes for about 6 seeds in 10, so every seeded game plays out differently. The pinned stranded seeds in `lib/__tests__/simulation.test.ts` were re-derived from the same 6,000-game sweep: 9 stranded before, 4 after, no stalls. With End turn always on show the action bar holds three buttons from the first frame; the hint text ran into the turn name, so the bar got a gap and the name no longer wraps. `design/mechanics.md` § Starting hand still says 4 cards and a cap of 6 while the code deals 3 with a cap of 5: older drift, not touched here.
**Commit(s):** `efb1731`..HEAD of this push
