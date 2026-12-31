# Journal — #369: Replace unknown-provenance Rider-Waite JPEGs with public-domain Pam-A scans

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

Context: the 22 card JPEGs shipped since #208 (`public/rider-waite-cards/`,
199×340, 12–18 KB) had no recorded source and a colourway matching the
US Games 1971 recolour, which US Games claims copyright on. The 1909/1910
Pamela Colman Smith art itself is public domain everywhere (US: pre-1931
publication; UK/EU: Smith d. 1951 → PD 2022-01-01). This branch swaps in
SHA-1-verified Wikimedia Commons scans of the 1910 "Pam-A" printing and
derives runtime WebPs from them.

---

## 2026-10-19T18:56:32-04:00 — push 1: PD scans in, runtime WebPs, review fixes

**Pushed:** chore(assets): add public-domain 1910 Pam-A Rider-Waite-Smith major arcana scans; feat(cards): serve WebPs derived from the public-domain Pam-A scans; fix(cards): address review — regenerate marketing shots, guard the image map, soften licence wording; docs(assets): link marketing-cap follow-up #370.
**Why:** The 22 card JPEGs shipped since #208 had no recorded source and matched the US Games 1971 recolour. Swap to SHA-1-verified Commons scans of the 1910 Pam-A printing (PD everywhere) and derive 400px WebPs for runtime.
**Notes:** The `assets/` copy turned out to be a byte-identical duplicate of `public/rider-waite-cards/`, so scope widened from "swap a source folder" to the shipped images, `rw-image-map.ts`, and baselines. ArcanumCard's crop/filter needed no change (checked by rendering /demo/cards). A dev server from the main checkout was already on :3000, which Playwright would have reused and screenshotted the *old* art — ran e2e and re-captures against a worktree server on :3010 via `PLAYWRIGHT_BASE_URL`. Only card-bearing baselines (demo-cards, demo-hand, play-mid-game, arcana-13) plus about/home (they embed the marketing PNGs) were re-captured; the other 25 drift locally from atmosphere noise (PSNR 27–40 dB) and were deliberately reverted. Plain `--update-snapshots` rewrote nothing because the new art sits inside the 3.5 % threshold; needed `--update-snapshots=all`. Marketing pack was already ~2.8 MiB against its 1.5 MiB cap before this branch (→ #370). code-reviewer pass 1: Fix (stale marketing shots; forward-only removal caveat; legal wording; existence test). Pass 2 on cc152d7: Ship, three minors (one fixed in 7e2a9f4, #370/#371 filed). Full local gate: verify + build via `SKIP_E2E=1 pnpm ci:local`; e2e 104 passed / 66 env-gated skipped against :3010; integration auto-skipped by path filter (same filter as hosted CI).
**Commit(s):** `3f550ba..7e2a9f4` plus this journal commit

---

## 2026-12-31T00:28:46-05:00 — push 2: fresh review two months on, three minors fixed

**Pushed:** test(cards): assert each arcanum maps to its own numbered file; docs(cards): limit rebuild recipe to numbered scans, fix art-zone comment.
**Why:** PR #372 sat open since October, so its review and local-CI evidence were stale. A new worker session re-ran both on `d3e2bf4` (still 0 behind `main`) and fixed the small findings in place.
**Notes:** code-reviewer, fresh pass on `d3e2bf4`: Ship, no critical or significant findings. It re-derived all 22 SHA-1s against the live Commons API and rebuilt the WebPs byte-identical from the recipe. Minors fixed here: the map test could not catch a swapped pair (8 ↔ 11), the rebuild loop globbed every JPEG in the source folder, and a comment still said "Rider-Waite JPG". Manual follow-up filed as #380: the main checkout holds an untracked copy of the old art that a PR cannot delete. Local e2e surprise: the first `pnpm ci:local` failed 37 visual-regression checks, including pages with no card art. Cause was the worktree's October `.next` cache — the dev server served CSS without the web fonts, so every page rendered in fallback serif. Setting the cache aside fixed it; `main` passed the same checks untouched. After that, full runs at Playwright's local default (4 workers, no retries) kept losing one or two tests to timing (`discard-pile.spec.ts:75` timeout, `demo-challenge` "two consecutive stable screenshots") while another project's jobs held the machine at load 21–26 on 8 CPUs; `demo-challenge` passes 9/9 alone and neither page is touched by this diff. The definitive e2e run therefore uses hosted CI's own settings (`--workers=1 --retries=1`, what `playwright.config.ts` applies under `CI`). Gate commands and exits for this head are in the PR body.
**Commit(s):** `802fac4..500919c` plus this journal commit

---

## 2026-12-31T13:29:14-05:00 — push 3: merge main for the e2e runner pin

**Pushed:** merge of `origin/main` (cc9fdf6, #391).
**Why:** Hosted e2e on push 2 failed before any test ran: `ubuntu-latest` had moved to 26.04 and Playwright 1.59.1 refuses to install Chromium there. #391 pins the e2e job to `ubuntu-24.04`; this branch needs it for hosted CI to start. Merged at the orchestrator's direction, no rebase.
**Notes:** Clean merge, no conflicts; the branch's own diff against `main` is unchanged. Local e2e now runs with `CI=1` and only when port 3000 is free, so Playwright starts this worktree's own server with CI's one worker and one retry and cannot reuse another worktree's (#390). Gate commands and exits for the new head are in the PR body. The legacy untracked JPEGs that #380 describes were reported already deleted from the main checkout, so that follow-up may have nothing left to do.
**Commit(s):** merge `3455efe` plus this journal commit
