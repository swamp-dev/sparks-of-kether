# Journal — #438: e2e fails with 30 visual diffs when one Google font download fails

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T05:34:22-05:00 — push 1: self-host the web fonts (option 1)

**Pushed:** Fraunces, Inter and Frank Ruhl Libre as font files in
`app/fonts/` with their OFL licences, loaded by `next/font/local` in
`app/fonts/index.ts`; `app/layout.tsx` sets the three `--font-*`
variables from it. A guard test (`tests/ci/self-hosted-fonts.test.ts`).
`E2E_OFFLINE=1` in `scripts/e2e-container.sh` (`--network none`).
Font notes updated in CLAUDE.md, `docs/typography.md`, the container
script, the e2e spec, `tailwind.config.ts` and one comment in
`.github/workflows/ci.yml`.
**Why:** `main` went red twice in a row when the dev server could not
download Frank Ruhl Libre from Google Fonts. Option 1 of the ticket
removes the download; option 2 would only rename the failure.
**Notes:**
- The files are the 13 WOFF2 subsets Google served for the requests
  `next/font/google` made, unchanged. Two of the built file hashes
  equal those of a build from `main`, and the 63 visual-regression
  tests pass against the old baselines with no network in the
  container. No baseline changed.
- `next/font/local` takes one `unicode-range` per call, so there is
  one call per subset (13) and each `--font-*` variable is a list of
  generated families. `latin` has to be last (its fallback face has no
  range and would hide anything after it), so the code points `latin`
  shares with other subsets are removed from those subsets' ranges.
  The comment in `app/fonts/index.ts` explains it. One full font file
  per family would be simpler but is several times the download.
- The loader needs literal arguments: ranges cannot be shared constants.
- `app/tokens/page.tsx` line 148 says "self-hosted via next/font".
  That is now true and the line is in a baseline, so it is unchanged.
- `mv` is aliased to `mv -i` in this shell; use `command mv -f` in the
  `/start-ticket` snapshot blocks.
**Commit(s):** `6a85db6..88224e6` plus this entry
