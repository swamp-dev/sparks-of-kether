# Journal — #382: ci: audit and trim hosted and local CI

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2026-12-31T14:42:57-05:00 — push 1: parallel jobs, container e2e, reproducible baselines

**Pushed:**

- `ci.yml`: build, e2e and integration no longer wait for verify. The
  e2e job runs in `mcr.microsoft.com/playwright:v<lockfile version>-noble`
  (no browser install, no runner-image pin). The build job caches
  `.next/cache`. The e2e path filter gains `data/**`, `tsconfig*.json`
  and `scripts/e2e-container.sh`.
- `scripts/e2e-container.sh` / `pnpm e2e:ci`: the same image locally,
  with its own dev server. `ci:local` uses it, and its verify stage
  gains `format:check` and the soft voice drift check.
- Visual regression: all 60 baselines regenerated in the image, compared
  only there, allowance 3.5% of pixels -> 300 px.
- Docs: `CLAUDE.md`, `docs/workflow.md`, `CONTRIBUTING.md`.

**Why:** #382. A full hosted run took 8 m 25 s because e2e (4 m 55 s)
waited for verify (3 m 24 s). Visual baselines passed only because 3.5%
absorbed the difference between two machines.

**Notes:**

- The 3.5% threshold had hidden real drift: the old baselines predate a
  typeface change and the starfield on some demo pages, and still
  passed. Regenerating is therefore a content re-baseline too.
- `play-mid-game` captured a lit Tree path in one run of three or four
  (2038 px). Clicking Begin leaves the pointer where a hand card then
  mounts; the card takes a hover and lights its path, and moving the
  pointer away did not always clear it. Waiting for the light to go out
  was not enough (it flaked again in the full gate). The walker now
  parks the pointer and presses Enter on Begin: 36 of 36 captures clean
  with retries off. The light that stays on with the pointer gone looks
  like an app bug in the hand's hover state; not investigated here.
- e2e cannot run against `next build && next start`: `/demo/*` and
  `/tokens` 404 in production builds. So the build job stays.
- Full-page captures show a flat grey band below the first viewport
  height, where the fixed atmosphere layer ends. It is a capture
  artifact, present in the old baselines too. Not fixed here.
- The dev server fetches web fonts from Google Fonts. A run without
  network renders fallback fonts; never commit baselines from one.
- Review round 1 (code-reviewer): fix. The e2e filter lacked `data/**`;
  the 0.1% ratio was too loose on tall pages. Both fixed in `56d4bec`.
- Review round 2: fix. The e2e filter also lacked `assets/**` and
  `test/**`, and the build filter `assets/**`: all three are imported by
  rendered pages. Added; `ci.yml` now says how to list the import roots.

**Commit(s):** `a912165..HEAD` of this push (walker fix `bea7917`, filter fix after it)

---

## 2026-12-31T15:35:34-05:00 — push 1 (second worker): path filters become deny-lists

**Pushed:**

- The entry above was written before a push that never happened: review
  round 3 rejected the branch and the first worker was released. This
  entry covers the same first push.
- `ci.yml` `detect changes`: the filters are deny-lists
  (`predicate-quantifier: 'every'`). Build and e2e share one filter and
  skip only for a docs-only change; integration also skips for a
  UI-only change. `scripts/ci-local.sh` mirrors it with two regexes.
- `tests/ci/path-filters.test.ts`: derives the `@/` import closure of
  `app` and of `tests`, and fails when a filter excludes a directory in
  it, excludes a config file the job reads, or when the two files
  disagree about a path.
- Merged `origin/main` (#368) into the branch.

**Why:** three review rounds each found one more directory a gated job
reads and its allow-list missed (`data`, then `assets` and `test`, then
all of `lib` and `engine` for integration, whose filter named a
`lib/db` that does not exist). An allow-list fails open: what nobody
listed skips the job. A deny-list fails closed.

**Notes:**

- Cost: integration now runs for most code PRs. It is 96 s hosted and
  not the slowest job, so wall-clock does not move.
- A skip cannot be shown on this PR: it changes the workflow, so every
  job runs. If the quantifier were ignored, `**` would match every file
  and every job would always run.
- The test reads the YAML with a line parser and accepts three pattern
  shapes only; a new shape fails the test until it is taught.
- `ci:local` stage times on this branch, load average about 13: verify
  187 s, build 42 s, e2e 275 s, integration 60 s.

**Commit(s):** `ee1da48`, `8d54f1d`, `5624dd7`, and this entry

**Review round 1 of the second attempt (code-reviewer): fix.** No gap
found in the hosted filters; three faults in the local gate, fixed in
`b65d4bc`:

- The filter fed the change list to `grep -q` through a pipe under
  `pipefail`. On a long list `grep` left first, `printf` died of
  SIGPIPE and the 141 read as "nothing to run": stages skipped, then
  `ALL CI JOBS PASSED`. The lists moved to `scripts/ci-path-filter.sh`
  (here-string), and the test now runs that script, 5000 paths
  included.
- `git diff --name-only` folds a rename into its new path. Now
  `--no-renames`.
- `scripts/e2e-container.sh` mounted only the checkout, so a worktree
  with the usual `node_modules` symlink had no Playwright in the
  container. This worktree has a real directory, which is why no run
  here showed it. Tried with a symlinked and a dangling link.
