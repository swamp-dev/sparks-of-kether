# Ticket workflow

The canonical 8-step process for any change to this repo. **Source of truth.**
`CLAUDE.md`, the global rules under `~/.dotfiles/.claude/rules/`, and the
user-level workflow skills (`/start-ticket`, `/finish-ticket`,
`/ship-ticket`, under `~/.claude/skills/`) all defer to this doc on
project specifics. This repo tracks no skills of its own. If you change
the workflow, change it here first.

---

## The eight steps

| # | Step | Automation |
|---|---|---|
| 1 | Worktree + branch off latest `main`; read the ticket fully | `/start-ticket <N>` |
| 2 | Implement, with TDD where it makes sense | manual |
| 3 | Code review via the `code-reviewer` subagent | `/finish-ticket` |
| 4 | Fix critical and significant findings | manual |
| 5 | Re-review if the fixes were substantial (see heuristic below) | `/finish-ticket` re-fires the reviewer |
| 6 | Open the PR — Conventional-Commit title, `Closes #NN` in body, link to `journal/<NN>-<slug>.md` + short excerpt | `/finish-ticket` |
| 7 | When hosted CI is green, **merge** | `/ship-ticket <P>` |
| 8 | Cleanup — comment closeout note on the ticket(s), remove worktree, delete branch | `/ship-ticket <P>` |

Steps are sequential. No skipping. Step 7 is **gated** — see "Self-merge
authority" below.

---

## Per-PR checklist (mandatory)

Every PR clears this five-step checklist before it ships. This is the
mandatory checklist from `~/.dotfiles/.claude/rules/local-ci-and-admin-merge.md`,
restated here so this doc is self-contained.

1. **Code review** — invoke the `code-reviewer` subagent on the diff.
2. **Address findings** — fix every critical and significant item; defer
   minor items to the PR body.
3. **Run all CI jobs locally** — `pnpm ci:local` runs the four
   hosted-CI jobs (verify, build, e2e, integration) as stages, with the
   same commands and the same path filter. All must pass. The e2e stage
   runs in the Playwright container image the hosted job uses, so it
   needs Docker and gives the same visual-regression result as hosted
   CI. `CLAUDE.md` § Test commands lists what each stage checks.
4. **Apply fixes** for anything that fails. If a fix touches behaviour
   outside the original review's scope, restart the checklist.
5. **Re-review on low confidence** — if step 4 was non-trivial, run
   `code-reviewer` again before declaring the PR ready.

These five steps run **every time**, regardless of hosted-CI status.
`/finish-ticket` runs steps 1–3 and 5; in this repo step 3 is
`pnpm ci:local`.

### "Substantial fix" heuristic for step 5

`/finish-ticket` re-fires the reviewer automatically if **any** of these
hold for the diff between first review and current state:

- New files added that weren't in the original review.
- More than 50 net lines added since first review.
- Any new exported / publicly-used symbol introduced.
- The fix landed in an area flagged critical or significant by the first
  pass (not just minor lint nits).

If none of these hold, treat the fix as minor and skip re-review.

---

## Self-merge authority

By default in `~/.dotfiles/.claude/rules/collaboration.md`, agents do not
merge — the user merges. **For this project, that default is relaxed
under explicit conditions.** Every agent merge goes through
`~/.claude/tools/ship/ship-guard`, which `/ship-ticket` calls; an agent
never runs `gh pr merge` directly. This repo writes no checklist stamp:
skip the stamp steps in `/finish-ticket` and `/ship-ticket`, and never
pass `--stamp`.

An agent merges only when **every** condition in both lists below
holds. The lists are separate because the tool enforces only the first.

### What `ship-guard` enforces

`ship-guard` takes one PR per call and refuses unless:

- The PR's base is `main`, GitHub does not report it blocked, and
  `main` itself is not red.
- Hosted CI is green on the PR head at the merge moment: every job
  passed and none is in flight. A job the path filter skipped
  (`.github/workflows/ci.yml`, job `changes`) counts as passed, as long
  as the `changes` and `verify` jobs passed on that head.
- Under `--orchestrated`, the worker's status file holds evidence with
  `verdict: ship`, a `head_sha` equal to the PR head, `reviewers`
  naming `code-reviewer`, and a non-empty `ci_commands` list in which
  every command exited 0.
- Under `--attested`, the session is not a worker that an orchestrator
  started.

It then squash-merges, pinned to the head it checked.

### What the merging agent checks

Nothing enforces these. `ship-guard` does not refuse when one fails, so
check each before you run it:

- **Checklist evidence covers the PR's current head.** There are two
  modes, one per kind of session:
  - **Interactive session** (`ship-guard <P> --attested`).
    `ship-guard` reads no evidence in this mode and ties the
    attestation to no commit. `/ship-ticket` asks the user to attest,
    in that session, that `code-reviewer` ran on this branch, that
    every critical and significant finding was addressed, and that the
    full local CI (`pnpm ci:local` — every stage the path filter runs,
    not only typecheck, lint and unit tests) passed. Name the head SHA
    in the question, and ask again if the head moves after the answer.
    "No" or an unclear answer means no merge.
  - **Orchestrated session** (`ship-guard <P> --orchestrated <worker
    status file>`). The worker that ran `/work-ticket` writes the
    evidence above to its status file. The orchestrator checks that
    `ci_commands` covers every CI job the path filter runs for the diff
    — `ship-guard` checks only the exit codes, so a list of typecheck,
    lint and unit tests would pass it. A job the filter skipped is
    named in the evidence `note`, never listed with exit 0. The
    orchestrator merges; the worker never does. The conditions are in
    `collaboration.md` § "Orchestrator merge authority".
- One PR per `/ship-ticket` invocation. The agent never sweeps "all
  green PRs" or anything resembling the 2026-04 11-PR autonomous-merge
  incident.
- The PR's title and body match what `/finish-ticket` produced — no
  silent edits between checklist completion and merge.
- Nothing reserves the merge for the owner. The owner merges a PR when
  it or its ticket carries the `needs-human-merge` label
  (`gh pr view <P> --json labels`, `gh issue view <N> --json labels`),
  and any **gate-introducing PR**: one that changes how the checklist
  or the merge gate works. That covers this section and § Per-PR
  checklist, the merge rules in `CLAUDE.md`, `.claude/settings.json`
  hooks, `.claude/agents/code-reviewer.md`, the jobs or path filters in
  `.github/workflows/ci.yml`, `scripts/ci-local.sh`,
  `scripts/ci-path-filter.sh`, `scripts/e2e-container.sh` and the
  `ci:local` scripts in `package.json`. An agent that satisfies a gate
  it has just changed cannot be told apart from one that bypassed it
  (#437, reverted). If it is unclear whether a PR counts, the owner
  merges.

If any condition fails, stop and report. The user merges manually from
there.

**Adversarial limit:** agents write the evidence themselves. In
orchestrated mode `ship-guard` catches a head that moved, a missing
`code-reviewer` and a failed command. It does not catch a partial CI
list, anything behind an attestation, or forged evidence. Never write
evidence for a review or a CI run that did not happen.

**This is not the admin-merge bypass** in
`~/.dotfiles/.claude/rules/local-ci-and-admin-merge.md`. That bypass is
for hosted-CI infrastructure failure and stays a separate, narrower
decision.

---

## Cleanup

After merge, `/ship-ticket` does the following (in an orchestrated
session the orchestrator runs it, not the worker):

1. For every ticket the PR closes (`gh pr view <P> --json
   closingIssuesReferences`), `gh issue comment <N>` with a one-paragraph
   closeout note: what shipped, anything to watch for, link to PR.
   `Closes #NN` in the PR body has already changed the issue state — the
   comment is just the human-readable record.
2. Remove the worktree `../sok-<N>-<slug>` and delete the local and
   remote branch, only through the guarded block in `/ship-ticket`
   step 7 (`collaboration.md` § "Standing grant: post-merge cleanup").
   If the worktree has uncommitted changes, stop and report. A squash
   merge makes `git branch -d` refuse; the block uses `-D` only when
   the local tip equals the merged head. The worktree's `node_modules`
   is ignored by git and goes with it.

Cleanup runs in the same session as the merge. There is no longer a
"separate session" requirement.

---

## Branches, commits, naming

- **Worktree:** `../sok-<N>-<slug>` (the `sok-` prefix avoids collisions
  with other repos in `~/dev/`).
- **Branch:** `<type>/<N>-<slug>` where `<type>` ∈ `feat`, `fix`, `chore`,
  `refactor`, `test`, `docs`. `<N>` is the ticket number.
- **Commits:** Conventional-Commit format,
  `<type>(<scope>): <short summary>`. For TDD work, separate the failing-
  test commit from the implementation commit.
- **PR title:** Conventional-Commit format. **PR body** must contain
  `Closes #NN` on its own line and link to the per-ticket Journal file
  (`journal/<NN>-<slug>.md`) plus a short excerpt of the most recent
  entry. The per-ticket file stays the source of truth — if you revise,
  edit the file and regenerate the PR body.

---

## Worktree setup

`/start-ticket` creates the worktree and the branch. The skill writes
the path as `../<N>-<slug>`; in this repo use `../sok-<N>-<slug>`
(§ Branches, commits, naming) wherever it appears. Two more steps are
specific to this project. Do both before any code.

1. **Install dependencies in the worktree.** A new worktree has no
   `node_modules`:

   ```bash
   cd ../sok-<N>-<slug> && pnpm install --frozen-lockfile
   ```

   With a warm pnpm store this takes seconds. Do **not** symlink
   `node_modules` from the main checkout, as the retired project
   `/start-ticket` did (its step 6a). An install inside a linked
   worktree writes through the link and repoints the main checkout's
   packages at that worktree's `.pnpm` directory; when the worktree is
   removed, the main checkout and every other linked worktree break. If
   you meet a `node_modules` symlink in an old worktree, remove the
   link (`rm`, no trailing slash) and install.

2. **Create the Journal file** `journal/<N>-<slug>.md` with the header
   template from [`../journal/README.md`](../journal/README.md). If the
   file already exists and you are continuing a failed attempt or
   resuming your own claim (`/start-ticket` steps 1b and 5), append to
   it. Otherwise stop and report.

---

## Journal every push

Every `git push` on a feature branch — initial, review fixes, doc
tweaks, CI-green attempts — gets **one** entry appended to the bottom
of **this branch's per-ticket file** at
[`../journal/<NN>-<slug>.md`](../journal/README.md). Append-only;
never edit past entries. Write the entry *before* the push so it
lands in the same push.

The per-ticket layout (#429 / B2) replaced the legacy monolithic
`Journal.md` to eliminate the merge-conflict surface where every
concurrent PR fought for the bottom of one file. `Journal.md` at the
repo root is **frozen** — read-only history; never write to it.

The agent writes every entry, the one for the final pre-PR push
included: `/finish-ticket` has no Journal step of its own and defers
to this section. The file is created during § Worktree setup; if it is
missing at the first journal write, the agent creates it inline using
the template in [`../journal/README.md`](../journal/README.md).

Commit each entry before the last `pnpm ci:local` run and the last
review verdict. A later commit moves the head and makes the merge
evidence stale.

**Backfill before the final push.** Before the push that opens the PR,
walk `git log origin/main..HEAD` and check that every earlier push has
its entry. For a push without one, add the entry instead of stopping:

- Take push boundaries from `git reflog show --date=iso origin/<branch>`
  ("update by push" lines) where it has them; otherwise write one entry per commit.
- Fill **Pushed** from the commit subject, **Why** from the first line
  of the commit body (or the commit's type and scope), **Notes** with
  `none`, **Commit(s)** with the SHA range, and the heading with the
  commit's authored timestamp.
- Append the backfilled entries oldest first, and say in the session
  which entries were backfilled.

The Journal records what each push held, why, and what each review
found. `/ship-ticket` does not read it.

---

## Where to find what

| Question | File |
|---|---|
| Per-PR checklist (canonical) | `~/.dotfiles/.claude/rules/local-ci-and-admin-merge.md` |
| Default merge authority across projects | `~/.dotfiles/.claude/rules/collaboration.md` |
| Generic 9-step end-to-end process | `~/.dotfiles/.claude/rules/end-to-end-process.md` |
| This project's stack, naming, test commands | [`../CLAUDE.md`](../CLAUDE.md) |
| Game design (rules) | [`../design/`](../design/) |
| Symbolic reference data | [`../reference/`](../reference/) |
| Build log (current per-ticket entries) | [`../journal/`](../journal/README.md) |
| Build log (legacy / pre-#429 history) | [`../Journal.md`](../Journal.md) |

---

## One last thing

If you're an agent and the workflow seems to want you to do something
risky — sweep multiple PRs, force-push, bypass the checklist — **stop
and ask the user**. The conditions in this doc are deliberately tight;
when in doubt, default to the more conservative read.
