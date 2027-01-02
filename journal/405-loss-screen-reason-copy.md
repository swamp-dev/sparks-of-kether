# Journal — #405: Loss screen names the wrong reason for a non-stranded loss

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T06:26:07-05:00 — push 1: one loss sentence per engine loss reason

**Pushed:** `LOSS_COPY` in `components/game/PlayScreen.tsx`, a record keyed
by the engine's loss-reason union (`separation-overflow`, `stranded`,
`illumination-gap`), replaces the ternary that sent every reason but
overflow to the stranded line. Three tests in `PlayScreen.kether.test.tsx`,
named as the ticket's `verify:` lines ask.
**Why:** an Illumination-gap loss at the ritual read "The team is stranded."
**Notes:** the ticket cites `PlayScreen.tsx:492-494` on fdc4b93; since #432
the fallback is `strandedLossCopy(turn.state)`, which the `stranded` reason
keeps. `EndgameStatus.reason` is optional in the engine type and the engine
is out of scope, so the render guards `reason !== undefined`; every `lost`
return sets one. The held-player test (deferred from #404) passed before the
fix: it pins behaviour that already held. Review (code-reviewer on 29ff368):
ship, 0 critical, 0 significant; its one code minor (assertions indexed by
object order) is fixed in this push. Local `ci:local` showed the known flake
#442 (`e2e/full-playthrough.spec.ts:104`, seed 375) once; it passed on retry.
**Commit(s):** `4b11fec..HEAD`
