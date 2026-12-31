#!/usr/bin/env bash
# scripts/ci-local.sh — run every CI job locally. Fails fast: any job
# that exits non-zero stops the script and the overall run is red.
#
# Stage here            Job in `.github/workflows/ci.yml`
#   path filter           detect changes
#   1. verify             typecheck + lint + test
#   2. build              production build
#   3. e2e                end-to-end (playwright)
#   4. integration        real-Supabase integration
#
# Each stage runs the same commands as its job; change the two files
# together. Hosted CI runs the jobs side by side, this script one
# after another. The e2e stage runs in the same container image as
# the hosted job (`scripts/e2e-container.sh`), so it needs Docker, as
# the integration stage does.
#
# Used by `pnpm ci:local`. The point is the per-PR checklist in
# `~/.claude/rules/local-ci-and-admin-merge.md` — every PR runs this
# (or its equivalent jobs individually) before review-fixes are
# declared done.
#
# Skip flags via env var:
#   SKIP_BUILD=1        — skip production build
#   SKIP_E2E=1          — skip end-to-end (Playwright)
#   SKIP_INTEGRATION=1  — skip real-Supabase integration
#   SKIP_PATH_FILTER=1  — disable auto-detection (run everything)
#
# Manual skip flags are escape hatches for local iteration; never set
# them when running the checklist for a PR that's about to merge.
#
# Auto path-filter: when none of the above are set, the script
# diff-checks against `origin/main` and auto-skips jobs whose paths
# weren't touched. Mirrors `.github/workflows/ci.yml`'s `changes` job
# so local + hosted runs gate on identical conditions. Conservative —
# any uncertainty (no merge-base, on main, untracked files) means run
# everything.

set -euo pipefail

# Auto path-filter: set SKIP_BUILD / SKIP_E2E / SKIP_INTEGRATION based
# on what the current branch touched relative to origin/main. The path
# globs here mirror the `changes` job filters in
# `.github/workflows/ci.yml`. Drift breaks the local/hosted parity
# guarantee — keep them in sync.
maybe_apply_path_filter() {
  if [[ "${SKIP_PATH_FILTER:-}" == "1" ]]; then
    return 0
  fi
  # Need a merge-base with origin/main. If origin/main isn't fetched
  # yet, or HEAD is at the merge-base (we're on main / brand-new
  # branch), bail out — running everything is the safe default.
  local base
  base=$(git merge-base origin/main HEAD 2>/dev/null) || return 0
  if [[ "$base" == "$(git rev-parse HEAD)" ]]; then
    return 0
  fi

  # Combine committed diff + dirty working tree so a pre-commit run
  # gates on what's actually about to land. `--name-only` against the
  # working tree picks up untracked + modified + renamed-destination
  # consistently; `git status --porcelain` would emit `R old -> new`
  # which a naive strip mishandles.
  local changed
  changed=$({
    git diff --name-only "$base" HEAD
    git diff --name-only HEAD
    git ls-files --others --exclude-standard
  } | sort -u)
  if [[ -z "$changed" ]]; then
    return 0
  fi

  # Returns 0 (match) if any line in $changed matches one of the
  # ERE alternation patterns passed as args.
  matches() {
    local pattern="$1"
    printf '%s\n' "$changed" | grep -Eq "$pattern"
  }

  # Keep these globs in lock-step with the `changes` job filters in
  # `.github/workflows/ci.yml`. Workflow-file edits trigger every
  # category so CI changes self-validate.
  local code_re='^(app/|components/|lib/|engine/|data/|assets/|tests/|test/|__tests__/|next\.config\.|tailwind\.config\.|postcss\.config\.|package\.json$|pnpm-lock\.yaml$|tsconfig.*\.json$|vitest\.config\.|playwright\.config\.|\.github/workflows/)'
  local e2e_re='^(app/|components/|engine/|lib/|data/|assets/|test/|e2e/|public/|scripts/e2e-container\.sh$|next\.config\.|tailwind\.config\.|postcss\.config\.|package\.json$|pnpm-lock\.yaml$|tsconfig.*\.json$|playwright\.config\.|\.github/workflows/)'
  local integration_re='^(lib/db/|supabase/|tests/integration/|package\.json$|pnpm-lock\.yaml$|\.github/workflows/)'

  if [[ -z "${SKIP_BUILD:-}" ]] && ! matches "$code_re"; then
    export SKIP_BUILD=1
  fi
  if [[ -z "${SKIP_E2E:-}" ]] && ! matches "$e2e_re"; then
    export SKIP_E2E=1
  fi
  if [[ -z "${SKIP_INTEGRATION:-}" ]] && ! matches "$integration_re"; then
    export SKIP_INTEGRATION=1
  fi
}

maybe_apply_path_filter

# Colour helpers (disable if not a TTY).
if [[ -t 1 ]]; then
  bold=$(tput bold); reset=$(tput sgr0); cyan=$(tput setaf 6); green=$(tput setaf 2); red=$(tput setaf 1)
else
  bold=""; reset=""; cyan=""; green=""; red=""
fi

step() {
  printf "\n%s%s━━━ %s ━━━%s\n" "$bold" "$cyan" "$1" "$reset"
}
ok() { printf "%s✓ %s%s\n" "$green" "$1" "$reset"; }
fail() { printf "%s✗ %s%s\n" "$red" "$1" "$reset"; exit 1; }

# 1. verify — typecheck + lint + format check + voice drift + test:coverage
step "verify (typecheck + lint + format:check + test:coverage)"
pnpm typecheck || fail "typecheck"
pnpm lint || fail "lint"
pnpm format:check || fail "format:check"
# Soft gate, as in the hosted job (`continue-on-error`): report drift,
# don't fail on it. See the note on that step in `ci.yml`.
pnpm voice:check-drift || printf "%svoice drift check failed (soft gate, not blocking)%s\n" "$red" "$reset"
pnpm test:coverage || fail "test:coverage"
ok "verify passed"

# 2. build — production Next.js build (skip via SKIP_BUILD=1)
if [[ "${SKIP_BUILD:-}" == "1" ]]; then
  step "build — SKIPPED (no code-path changes since origin/main)"
else
  step "build (next build)"
  pnpm build || fail "build"
  ok "build passed"
fi

# 3. e2e — Playwright (skip via SKIP_E2E=1)
if [[ "${SKIP_E2E:-}" == "1" ]]; then
  step "e2e — SKIPPED (no e2e-relevant paths changed, or SKIP_E2E=1)"
else
  step "e2e (Playwright)"
  # Runs in the Playwright container image the hosted job uses, with
  # its own dev server: it cannot pick up a server another worktree
  # left on localhost:3000 (#390), and the visual-regression
  # comparison renders as it does on hosted CI.
  bash scripts/e2e-container.sh || fail "e2e"
  ok "e2e passed"
fi

# 4. integration — real-Supabase (skip via SKIP_INTEGRATION=1)
if [[ "${SKIP_INTEGRATION:-}" == "1" ]]; then
  step "integration — SKIPPED (no integration-relevant paths changed, or SKIP_INTEGRATION=1)"
else
  step "integration (real-Supabase via local stack)"
  # Boot the full Supabase stack — Postgres + GoTrue + PostgREST +
  # Realtime — in Docker. Migrations apply automatically. `db
  # start` (just Postgres) is NOT enough; the integration tests
  # use `signInAnonymously` which needs GoTrue.
  #
  # Catch INT/TERM explicitly: bash's EXIT trap doesn't fire on
  # uncaught signals, so a Ctrl-C mid-run would otherwise leave the
  # Supabase containers running.
  trap 'pnpm exec supabase stop --no-backup > /dev/null 2>&1 || true' EXIT INT TERM
  # Reap any stray stack from a prior run that exited abruptly
  # (terminal close, parent-process kill — bash's EXIT trap doesn't
  # fire in those cases). Idempotent: `supabase stop` no-ops when
  # nothing is running, so this is safe to call unconditionally.
  pnpm exec supabase stop --no-backup > /dev/null 2>&1 || true
  # Retry `supabase start` with backoff. After `supabase stop`,
  # Docker's userland proxy can still hold the port for a short
  # window even after `ss` shows nothing listening — the kernel
  # has freed the listener but the proxy hasn't been torn down. An
  # immediate `supabase start` then fails with `bind: address
  # already in use`. Three attempts with growing backoff
  # (0.5 s → 1 s → 2 s) covers that window without imposing a
  # baseline delay on the common case where nothing was bound.
  start_ok=0
  for attempt in 1 2 3; do
    if pnpm exec supabase start > /tmp/sok-supabase-start.log 2>&1; then
      start_ok=1
      break
    fi
    if grep -q "address already in use" /tmp/sok-supabase-start.log; then
      printf "%s  supabase start hit a port race (attempt %d) — backing off\n" \
        "$cyan" "$attempt"
      sleep $(awk "BEGIN { print $attempt * 0.5 }")
      pnpm exec supabase stop --no-backup > /dev/null 2>&1 || true
      continue
    fi
    cat /tmp/sok-supabase-start.log >&2
    fail "supabase start"
  done
  rm -f /tmp/sok-supabase-start.log
  if [[ "$start_ok" != "1" ]]; then
    fail "supabase start (port stayed busy across 3 attempts)"
  fi

  # `supabase status -o env` writes to a tmpfile that contains a
  # service-role JWT (admin bypass on the local stack). Source it,
  # promote to the names the test setup expects, then unlink — the
  # values live in env vars from this point on, no reason to leave
  # them on disk.
  envfile=$(mktemp -t sok-supabase.env.XXXXXX)
  pnpm exec supabase status -o env > "$envfile"
  # shellcheck disable=SC1090
  set -a; source "$envfile"; set +a
  rm -f "$envfile"
  export SUPABASE_URL="$API_URL"
  export SUPABASE_ANON_KEY="$ANON_KEY"
  export SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY"

  pnpm test:integration || fail "test:integration"
  ok "integration passed"
fi

printf "\n%s%s✓ ALL CI JOBS PASSED%s\n" "$bold" "$green" "$reset"
