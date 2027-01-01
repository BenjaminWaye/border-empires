#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
worktrees_root="$repo_root/.codex-worktrees"
slug="${1:-}"
start_point="${2:-origin/develop}"

if [[ -z "$slug" ]]; then
  printf 'Usage: %s <slug-or-branch> [start-point]\n' "$(basename "$0")" >&2
  exit 1
fi

if [[ "$slug" == */* ]]; then
  branch="$slug"
  name="${slug##*/}"
else
  branch="agent/$slug"
  name="$slug"
fi

worktree_path="$worktrees_root/$name"

if [[ -e "$worktree_path" ]]; then
  printf 'Worktree path already exists: %s\n' "$worktree_path" >&2
  exit 1
fi

mkdir -p "$worktrees_root"

# Sweep merged, clean worktrees older than a day in the background, so finished
# work never piles up and creating a worktree never waits on it. The age guard
# means the worktree created below is never swept. Log: <git dir>/worktree-gc.log.
# Opt out with BE_WORKTREE_GC=0.
if [[ "${BE_WORKTREE_GC:-1}" != "0" && -x "$repo_root/scripts/worktree-gc.sh" ]]; then
  gc_log="$(git -C "$repo_root" rev-parse --path-format=absolute --git-common-dir)/worktree-gc.log"
  (cd "$repo_root" && nohup "$repo_root/scripts/worktree-gc.sh" --quiet >"$gc_log" 2>&1 &)
fi

if git -C "$repo_root" show-ref --verify --quiet "refs/heads/$branch"; then
  git -C "$repo_root" worktree add "$worktree_path" "$branch"
else
  git -C "$repo_root" worktree add -b "$branch" "$worktree_path" "$start_point"
fi

if ! pnpm --dir "$worktree_path" install --offline --frozen-lockfile; then
  pnpm --dir "$worktree_path" install --frozen-lockfile
fi

# Build workspace packages so tsc --noEmit works immediately in the worktree.
# simulation depends on shared → client-protocol → game-domain → sim-protocol.
pnpm --filter @border-empires/shared --filter @border-empires/client-protocol \
     --filter @border-empires/game-domain --filter @border-empires/sim-protocol \
     --dir "$worktree_path" build

printf 'Created worktree %s on %s\n' "$worktree_path" "$branch"
