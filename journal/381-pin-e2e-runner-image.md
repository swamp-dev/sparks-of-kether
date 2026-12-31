# Journal — #381: Pin the e2e job's runner image

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2026-12-31T12:46:54-05:00 — push 1: pin e2e to ubuntu-24.04

**Pushed:** `.github/workflows/ci.yml`: the `e2e` job runs on `ubuntu-24.04` instead of `ubuntu-latest`; the install-step comment names the pinned image.
**Why:** `ubuntu-latest` now resolves to Ubuntu 26.04. Playwright 1.59.1 has no dependency set for it, so `playwright install --with-deps chromium` fails before any test runs. Every PR that triggers e2e was blocked.
**Notes:** Only e2e is pinned. `detect changes`, `verify`, `build` and `integration` keep `ubuntu-latest`. The first three pass on 26.04. `integration` has not run on 26.04 before this PR, which triggers it through the workflow path filter; if it fails there, pin it too. None of the four installs release-specific browser libraries. Move the pin together with the Playwright bump that supports 26.04 (that bump needs new visual-regression baselines, so it needs its own ticket). The local gate cannot prove the runner image; the PR's own hosted e2e check is the proof.
**Commit(s):** `4130765` plus the comment fix that follows it
