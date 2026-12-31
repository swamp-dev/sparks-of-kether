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
`/finish-ticket` automates steps 1–2 and 5; `pnpm ci:local` is step 3.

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
never runs `gh pr merge` directly. `ship-guard` checks one PR against
its evidence, its base, `main` and hosted CI, then squash-merges it
pinned to the head it checked. It merges only when **all** of the
following hold:

- **Checklist evidence** names the PR's current head. There are two
  modes, one per kind of session:
  - **Interactive session** (`ship-guard <P> --attested`).
    `/ship-ticket` asks the user to attest, in that session, that
    `code-reviewer` ran on this branch, that every critical and
    significant finding was addressed, and that the full local CI
    (`pnpm ci:local` — every stage the path filter runs, not only
    typecheck, lint and unit tests) passed on the current head. "No"
    or an unclear answer means no merge. `ship-guard` refuses this
    mode in a worker session that an orchestrator started.
  - **Orchestrated session** (`ship-guard <P> --orchestrated <worker
    status file>`). The worker that ran `/work-ticket` writes evidence
    to its status file: `verdict: ship`, a `head_sha` equal to the PR
    head, `reviewers` naming `code-reviewer`, and `ci_commands` listing
    each local CI job with exit 0. The orchestrator checks that
    evidence and merges. The worker never merges. The conditions are in
    `collaboration.md` § "Orchestrator merge authority".
- Hosted CI is green on the PR head at the merge moment: every job
  passed, none in flight, none from an older commit. A job the path
  filter skipped (`.github/workflows/ci.yml`, job `changes`) counts as
  passed, as long as the workflow itself ran on that head.
- One PR per `/ship-ticket` invocation. The skill refuses a list of PRs.
  The agent never sweeps "all green PRs" or anything resembling the
  2026-04 11-PR autonomous-merge incident.
- The PR's title and body match what `/finish-ticket` produced — no
  silent edits between checklist completion and merge.
- Nothing reserves the merge for the owner. The owner merges a PR whose
  ticket carries the `needs-human-merge` label, and any
  **gate-introducing PR**: one that changes how the checklist or the
  merge gate works (this section, `.claude/settings.json` hooks,
  `.claude/agents/code-reviewer.md`, the CI workflow's job set). An
  agent that satisfies a gate it has just changed cannot be told apart
  from one that bypassed it (#437, reverted).

If any condition fails, `/ship-ticket` stops and reports. The user
merges manually from there.

**Adversarial limit:** agents write the evidence themselves. The gate
catches stale or mistaken evidence — a skipped review, a head that
moved, a fast-gate-only CI run — not evidence an agent forged on
purpose. Never write evidence for a review or a CI run that did not
happen.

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
2. `git worktree remove ../sok-<N>-<slug>` from the main repo. Never
   `--force` — if the worktree has uncommitted changes, stop and report.
   The worktree's `node_modules` is ignored by git and goes with it.
3. `git branch -d <type>/<N>-<slug>` to drop the local branch.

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

`/start-ticket` creates the worktree and the branch. Two more steps are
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
   file already exists, stop and report: it is left over from an
   earlier attempt.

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

**Backfill before the final push.** Before the push that opens the PR,
walk `git log origin/main..HEAD` and check that every earlier push has
its entry. For a push without one, add the entry instead of stopping:

- Take push boundaries from `git reflog show --date=iso <branch>`
  where it has them; otherwise write one entry per commit.
- Fill **Pushed** from the commit subject, **Why** from the first line
  of the commit body (or the commit's type and scope), **Notes** with
  `none`, **Commit(s)** with the SHA range, and the heading with the
  commit's authored timestamp.
- Append the backfilled entries oldest first, and say in the session
  which entries were backfilled.

`/ship-ticket` does not read the per-ticket Journal. The merge gate is
`ship-guard` (§ Self-merge authority). The Journal is the
**human-readable record** of what each push held and why, and of what
each review found. Cutting corners on it makes that record useless to
future readers.

---

## Where to find what

| Question | File |
|---|---|
| Per-PR checklist (canonical) | `~/.dotfiles/.claude/rules/local-ci-and-admin-merge.md` |
| Default merge authority across projects | `~/.dotfiles/.claude/rules/collaboration.md` |
| Generic 9-step end-to-end process | `~/.dotfiles/.claude/rules/end-to-end-process.md` |
| TDD patterns, bug-fix process | `~/.dotfiles/.claude/rules/development-workflow.md` |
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
