# Journal — #379: docs(workflow): align merge-gate docs with ship-guard; remove the dead stamp gate and shadowed project skills

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2026-12-31T16:39:52-05:00 — push 1: merge-gate docs rewritten, project skills deleted

**Pushed:** `docs/workflow.md` § Self-merge authority now describes `ship-guard` and its two evidence modes (user attestation; worker status-file evidence with the orchestrator merging). Stamp and "step 8.5" text removed from `docs/workflow.md`, `journal/README.md`, `CLAUDE.md`, `.claude/agents/code-reviewer.md`. The five shadowed project skills deleted; their project-only steps (worktree setup, Journal backfill, gate-introducing PRs) moved into `docs/workflow.md`.
**Why:** draft 1 for #379. The docs required a gate that no loaded skill writes.
**Notes:** The `node_modules` symlink of the old project `start-ticket` step 6a is retired, not carried over. The main checkout's `node_modules/prettier` pointed into `sok-369-rws-public-domain-scans`, a removed worktree, so a fresh link failed with `MODULE_NOT_FOUND`; an install had written through a link. The doc now says `pnpm install --frozen-lockfile` per worktree (7 s with a warm store). The main checkout's `node_modules` is still broken; not touched here. The `ci.yml` comment edit makes this PR run every CI job.
**Commit(s):** `102d198` and the commits after it up to the push (review round 1 fixes included: the doc now lists what `ship-guard` enforces apart from what the merging agent checks)
