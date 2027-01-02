#!/usr/bin/env bash
# scripts/e2e-container.sh — run the Playwright suite inside the same
# container image the hosted `end-to-end (playwright)` job uses.
#
# Used by `pnpm e2e:ci` and by the e2e stage of `pnpm ci:local`.
#
# Why a container:
#   - Visual-regression baselines only mean something when the render
#     that produced them can be reproduced. The image pins Chromium,
#     its system libraries and the system fonts, so a local run and a
#     hosted run compare against the same pixels.
#   - The container has its own network namespace, so the suite starts
#     its own dev server on its own `localhost:3000`. It cannot reuse a
#     dev server that another worktree left running (#390).
#
# The image tag follows the installed `@playwright/test` version, the
# same version the hosted job reads from `pnpm-lock.yaml`.
#
# Arguments pass through to `playwright test`:
#   pnpm e2e:ci                                         # whole suite
#   pnpm e2e:ci visual-regression --update-snapshots    # new baselines
#
# `E2E_OFFLINE=1 pnpm e2e:ci ...` starts the container with no network
# at all (`--network none`; its own `localhost` still works). The suite
# must pass that way: the image is already pulled, and the app's web
# fonts are files in `app/fonts/`, not a download (#438).
#
# Limits:
#   - Linux hosts only: the checkout's `node_modules` is mounted into a
#     Linux container, and a macOS or Windows install holds the wrong
#     native binaries.
#   - The container's dev server writes `.next/` in this checkout. Stop
#     a `pnpm dev` running in the same checkout first.
#   - The image's Node is newer than the Node 20 the hosted job sets
#     up. It only serves the pages; Chromium renders them.

set -euo pipefail

# `-P`: the physical path, so that it and the `readlink -f` below agree
# when the checkout is reached through a symlinked directory.
cd -P "$(dirname "$0")/.."

if ! command -v docker > /dev/null 2>&1; then
  echo "e2e-container: docker is not installed or not on PATH" >&2
  exit 1
fi

# The checkout is mounted at its own path, not at a fixed one, so that
# a `node_modules` symlink still resolves inside the container.
# Old worktrees may link `node_modules` to the main checkout's (see
# docs/workflow.md § Worktree setup); that directory is
# outside "$PWD" and gets its own read-only mount.
mounts=(-v "$PWD":"$PWD")
if [[ -L node_modules ]]; then
  modules=$(readlink -f node_modules || true)
  if [[ -z "$modules" || ! -d "$modules" ]]; then
    echo "e2e-container: node_modules is a symlink to a missing directory: $(readlink node_modules)" >&2
    exit 1
  fi
  mounts+=(-v "$modules":"$modules":ro)
elif [[ ! -d node_modules ]]; then
  echo "e2e-container: no node_modules here; run pnpm install first" >&2
  exit 1
fi

version=$(node -p "require('@playwright/test/package.json').version")
image="mcr.microsoft.com/playwright:v${version}-noble"

tty_flags=()
if [[ -t 0 && -t 1 ]]; then
  tty_flags=(-it)
fi

network_flags=()
case "${E2E_OFFLINE:-}" in
  '' | 0) ;;
  1) network_flags=(--network none) ;;
  *)
    echo "e2e-container: E2E_OFFLINE must be 1 or 0, not '${E2E_OFFLINE}'" >&2
    exit 1
    ;;
esac

# `--user` keeps the files the run writes into the mounted checkout
# (`.next/`, `test-results/`, `playwright-report/`, new baselines)
# owned by the caller. HOME must then point somewhere writable.
# `--ipc=host` is Playwright's recommendation for Chromium in Docker:
# the default 64 MB /dev/shm makes it crash on large pages.
# `CI=1` selects the same Playwright settings the hosted job runs with
# (one worker, one retry, no `test.only`).
# `${arr[@]+...}`: an empty array is an unbound variable to bash < 4.4
# under `set -u`. PLAYWRIGHT_RUN_REVIEW passes through when set, so the
# review-capture specs can run here too.
exec docker run --rm --init --ipc=host ${tty_flags[@]+"${tty_flags[@]}"} \
  ${network_flags[@]+"${network_flags[@]}"} \
  --user "$(id -u):$(id -g)" \
  -e HOME=/tmp \
  -e CI=1 \
  -e PLAYWRIGHT_BROWSERS_INSTALLED=1 \
  -e PLAYWRIGHT_IN_CONTAINER=1 \
  -e NEXT_TELEMETRY_DISABLED=1 \
  -e PLAYWRIGHT_RUN_REVIEW \
  "${mounts[@]}" \
  -w "$PWD" \
  "$image" \
  node_modules/.bin/playwright test "$@"
