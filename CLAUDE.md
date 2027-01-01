# CLAUDE.md

Canonical operational rules for any Claude agent working in this repo. This
file is auto-loaded at the start of every Claude session in `sparks-of-kether/`.

Read it before doing anything else. If you are not sure whether a rule applies,
default to the more conservative interpretation and surface the question to
the user.

---

## Project snapshot

**Sparks of Kether** is a cooperative real-time multiplayer web game — an
ascent up the Kabbalistic Tree of Life. The design/rules are locked in
`design/`; the symbolic data is in `reference/`; the implementation lives in
this repo.

- Rules: [`design/mechanics.md`](design/mechanics.md), [`design/shells.md`](design/shells.md)
- Reference data: [`reference/`](reference/) (sefirot, paths, arcana, letters, correspondences)
- Long-form ideation archive: [`KabballahGame.md`](KabballahGame.md) (historical only; do not treat as spec)
- Build log: [`journal/<NN>-<slug>.md`](journal/README.md) — per-ticket files, append-only, one entry per push. Legacy archive at [`Journal.md`](Journal.md) (frozen as of #429).

---

## Stack

| Area | Choice |
|---|---|
| Framework | Next.js 14 (App Router) |
| Language | TypeScript strict mode |
| Package manager | pnpm |
| Node | 20 LTS |
| Styling | Tailwind + per-Sefirah color tokens (typography: [`docs/typography.md`](docs/typography.md); motion & atmosphere: [`docs/motion.md`](docs/motion.md)) |
| Client state | Zustand |
| Backend | Supabase (Postgres + Realtime + anonymous auth) |
| Testing | Vitest + React Testing Library + Playwright |
| Deploy | Vercel (preview per PR) |

If a ticket wants to change one of these, the Epic (issue #1) must be
**updated** first — a comment is not sufficient. Do not drift silently.

---

## Working agreement

The canonical 8-step workflow lives in [`docs/workflow.md`](docs/workflow.md).
Read it before starting any ticket.

In summary: `/start-ticket <N>` (worktree + branch + read ticket) →
implement with TDD where it makes sense → `/finish-ticket` (local CI,
code-review, fix, re-review on substantial fixes, push, open PR; the
agent writes a Journal entry before every push, the skill does not) →
wait for hosted CI green → `/ship-ticket <P>` (merge + cleanup, **one PR
per invocation**). Under an orchestrator, `/work-ticket` drives these
steps and the worker never merges. These are the user-level skills; this repo tracks
none of its own, and `docs/workflow.md` holds the project-only steps
(§ Worktree setup, § Journal every push).

The five-step per-PR checklist (review → address → run all CI locally
→ fix → re-review on low confidence) is mandatory and lives in
`~/.dotfiles/.claude/rules/local-ci-and-admin-merge.md`.

Self-merge authority for this project is conditional. Every agent merge
goes through `ship-guard` (called by `/ship-ticket`) and needs
checklist evidence for the PR's head AND hosted CI green for that
specific PR. In an interactive session the evidence is the user's
attestation that review and full local CI ran; in an orchestrated
session it is the worker's status-file evidence, and the orchestrator
merges. `ship-guard` enforces only part of this; the agent checks the
rest. See `docs/workflow.md` § Self-merge
authority for the exact conditions, and `~/.dotfiles/.claude/rules/collaboration.md`
for the cross-project default ("user always merges") this relaxes.

---

## Do NOT

These are tripwires. If you find yourself about to do one, stop and ask.

- **Never `gh pr merge` outside the conditions in [`docs/workflow.md`](docs/workflow.md) § Self-merge authority.** The conditions are tight: checklist evidence for this specific PR's head (attested by the user in an interactive session, or written by the worker in an orchestrated one) AND hosted CI green at the merge moment AND one PR per `/ship-ticket` invocation, merged through `ship-guard`, AND nothing reserves it for the owner (`needs-human-merge` label, gate-introducing PR). Never sweep multiple PRs in a single shot. Outside those conditions, the user merges.
- **Never skip hooks** (`--no-verify`, `--no-gpg-sign`). If a hook fails, fix the underlying issue.
- **Never force-push** to `main` or any shared branch.
- **Never amend a pushed commit.** Create a new commit instead.
- **Never commit secrets.** `.env*` is gitignored; keep it that way. Same for any API keys, tokens, or credentials.
- **Never run destructive commands** (`git reset --hard`, `git clean -fd`, `rm -rf`, `git worktree remove --force`, branch delete) without explicit authorization for that specific action in the current session.
- **Never change stack choices** (framework, DB, test runner) without the Epic being updated first.
- **Never write files outside the repo** unless the ticket explicitly calls for it (e.g. `/tmp/` scripts).
- **Never** use the traditional named Qliphothic intelligences. Shells are referred to descriptively only (`Shell of Chesed`, `Shadow of Hod`). See `design/shells.md`.
- **Never** treat `KabballahGame.md` as authoritative. It is the ideation archive, preserved for history. The source of truth is `design/` and `reference/`.
- **Never** bump pnpm in `package.json` without also updating `.github/workflows/ci.yml` in the **same commit**. The `packageManager` field and the workflow's `pnpm/action-setup` version are both sources of truth — they must move together. Drift silently breaks CI.

---

## Naming conventions

| Kind | Convention | Example |
|---|---|---|
| Files | kebab-case | `user-service.ts` |
| React components | PascalCase | `TreeBoard.tsx` |
| Test files | `.test.ts` / `.test.tsx` suffix | `movement.test.ts` |
| Classes / interfaces / types | PascalCase | `GameState` |
| Functions / variables | camelCase | `canTravelPath` |
| Constants | SCREAMING_SNAKE_CASE | `MAX_PLAYERS` |
| Directories | kebab-case | `user-management/` |
| Branches | `<type>/<ticket-num>-<slug>` | `feat/11-movement-engine` |

TypeScript strict; no `any`; no `@ts-ignore`. If you reach for one of those,
the problem is upstream — fix it there.

---

## Test commands

```bash
pnpm install            # one-time
pnpm dev                # run the Next.js dev server
pnpm build              # production build (mirrors CI build job)
pnpm typecheck          # tsc --noEmit
pnpm lint               # eslint
pnpm test               # vitest run
pnpm test:watch         # vitest watch
pnpm test:coverage      # vitest run --coverage (mirrors CI verify)
pnpm test:integration   # real-Supabase via local stack (mirrors CI integration)
pnpm e2e                # playwright test on the host (quick iteration; skips visual-regression)
pnpm e2e:ci             # playwright test in the Playwright container image (mirrors CI e2e)
pnpm e2e:screenshots    # capture-only screenshots spec
pnpm screenshots        # multi-viewport review captures (PLAYWRIGHT_RUN_REVIEW=1)
pnpm mutation           # stryker mutation testing pilot
pnpm sim                # headless balance sweep, JSON summary (SIM_SEEDS=N, --out <file>)
pnpm format             # prettier --write
pnpm format:check       # prettier --check (no fixing)

# Opt-in aggregates that mirror the full hosted-CI workflow locally:
pnpm ci:local           # verify + build + e2e + integration. Fail-fast.
pnpm ci:local:fast      # verify + build only.
```

Hosted CI is the merge gate — the four jobs in
`.github/workflows/ci.yml` (verify, build, e2e, real-Supabase
integration) run side by side on every PR to `main`, and that green
check is the source of truth. A path filter skips build and e2e for a
docs-only PR (Markdown, `docs/`, `journal/`, `design/`, `reference/`,
`.claude/`) and skips integration for a PR that touches only those and
the UI (`app/`, `components/`, `assets/`, `public/`, `e2e/`); any other
path runs every job. `pnpm ci:local` runs the same four as stages, one
after another, with the same path filter
(`tests/ci/path-filters.test.ts` holds the two in step). It is not
auto-run.

- **verify** is typecheck, lint, format check, the voice drift check
  (reported, not blocking) and the unit suite with coverage thresholds.
- **e2e** runs in the Playwright container image, on hosted CI and in
  `pnpm ci:local` (`pnpm e2e:ci`). It needs Docker locally. The image
  starts its own dev server, so it never tests another worktree's
  server, and it is the only place the visual-regression baselines are
  compared. After an intended UI change, regenerate them with
  `pnpm e2e:ci visual-regression --update-snapshots`, look at the new
  images, and commit them in the same PR. The dev server downloads the
  web fonts from Google Fonts; a run without network renders fallback
  fonts, fails the text baselines, and must never produce new ones.

Skip flags for `ci:local` (local-iteration escape hatches, never set
on the definitive pre-merge run):

```bash
SKIP_E2E=1 pnpm ci:local           # skip Playwright
SKIP_INTEGRATION=1 pnpm ci:local   # skip Supabase boot
```

<!-- code-ref: package.json -->
<!-- code-ref: scripts/ci-local.sh -->

---

## Where to look

| Question | File |
|---|---|
| What are the rules of the game? | `design/mechanics.md` |
| How do Shells work? | `design/shells.md` |
| What are the 10 Sefirot? | `reference/sefirot.md` |
| What are the 22 paths? | `reference/paths.md` |
| What do the Hebrew letters mean? | `reference/hebrew-letters.md` |
| What do the Tarot cards correspond to? | `reference/arcana.md` |
| How do the symbolic systems cross-index? | `reference/correspondences.md` |
| What does each screen look like? | `docs/screens.md` |
| How does typography work (display / body / Hebrew)? | `docs/typography.md` |
| How do motion tokens / glow scale / atmosphere layers work? | `docs/motion.md` |
| What was built, by whom, what surprised them? | `journal/<NN>-<slug>.md` per ticket (current convention, post-#429) + `Journal.md` (legacy / frozen) + `docs/journal-archive/` (older months, sliced by `pnpm archive:journal` from the legacy file) |
| What work is queued? | GitHub issues (milestone: _MVP: Playable web version_) |
| What's the master plan? | Epic issue #1 |

---

## One last thing

If a ticket says to read a file, **read it fully** before writing code.
If a ticket is ambiguous, **ask the user** rather than guess. The design
docs are the source of truth; the ticket is the execution scope; this
file is the rules of the road.
