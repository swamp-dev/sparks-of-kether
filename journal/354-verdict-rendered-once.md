# Journal — #354: verdict quote is rendered twice in the result state

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T07:22:37-05:00 — push 1: verdict shown once

**Pushed:** `EncounterScreen` no longer passes the verdict line to the
header portrait as a caption. The result DialogueLine (speaker name and
colour) is the one place the verdict appears. The pass (Hod × Aries) and
fail (Gevurah × Capricorn) component tests now assert the verdict text
occurs once and that no `[data-avatar-caption]` renders.
**Why:** #354. The ticket offered two options; the short-epithet one
needs new per-avatar copy, so the caption was dropped.
**Notes:** `AvatarPortrait` keeps its `caption` prop and a comment that
says the result state fills it. Nothing passes it any more. Left alone:
the orchestrator scoped this ticket to `EncounterScreen.tsx`. No
visual-regression baseline changed (`pnpm e2e:ci` green without
`--update-snapshots`). The first `ci:local` run failed its integration
stage on a Docker name conflict (`supabase_analytics_sparks-of-kether`
already in use): another worktree's local stack shares the project name,
so two integration runs cannot overlap.
**Commit(s):** `aa7c7ea..3eadc67`
