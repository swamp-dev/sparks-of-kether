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
