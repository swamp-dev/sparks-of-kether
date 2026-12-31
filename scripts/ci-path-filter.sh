#!/usr/bin/env bash
# scripts/ci-path-filter.sh — which `ci:local` stages may be skipped
# for a set of changed paths.
#
# stdin:  changed paths, one per line.
# stdout: the stages to skip, one per line, out of `build`, `e2e`,
#         `integration`. Nothing printed means run everything.
#
# Deny-lists, as in the `changes` job of `.github/workflows/ci.yml`: a
# stage is skipped only when every changed path is on a list of paths
# the stage cannot read. Build and e2e skip for a docs-only change;
# integration skips for a change that is docs and UI only. A path on
# neither list runs everything, and so does an empty list.
#
# Keep the two regexes in step with the `!` patterns in `ci.yml`.
# `tests/ci/path-filters.test.ts` runs this script and reads that file,
# and fails when they disagree.

set -euo pipefail

docs_re='(^(docs|journal|design|reference|\.claude)/|\.md$)'
ui_re='^(app|components|assets|public|e2e)/'

changed=$(grep -v '^[[:space:]]*$' || true)
if [[ -z "$changed" ]]; then
  exit 0
fi

# Returns 0 if any changed path does NOT match the ERE in $1. A
# here-string, not a pipe: with `pipefail`, `grep -q` leaving at its
# first hit can kill the writer with SIGPIPE, and the pipeline's 141
# would read as "no such path" and skip a stage that must run.
any_outside() {
  grep -Evq "$1" <<< "$changed"
}

if ! any_outside "$docs_re"; then
  echo build
  echo e2e
fi
if ! any_outside "${docs_re}|${ui_re}"; then
  echo integration
fi
