#!/usr/bin/env bash
# Remove worktrees whose work is already merged, and delete their local branches.
#
# A worktree is removed only when ALL of these hold:
#   - it is not the main checkout, not locked, and not the worktree you run this from
#   - its HEAD commit is reachable from one of the base refs (default:
#     origin/develop and origin/main), so no commit can be lost
#   - `git status --porcelain` is empty (no modified or untracked files)
#   - no other registered worktree is nested inside it
#   - it was created more than --min-age-hours ago (default 24), so a fresh
#     worktree whose agent has not edited anything yet is never taken
# Ignored files (node_modules, dist, ...) are deleted with the folder.
# Remote branches are never touched.
#
# Usage: scripts/worktree-gc.sh [--dry-run] [--no-fetch] [--keep-branches]
#                               [--base <ref>]... [--min-age-hours N] [--quiet]
# Safe to run any time and from any worktree of this repo.
set -euo pipefail

dry_run=0
fetch=1
keep_branches=0
quiet=0
min_age_hours=24
bases=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) dry_run=1 ;;
    --no-fetch) fetch=0 ;;
    --keep-branches) keep_branches=1 ;;
    --quiet) quiet=1 ;;
    --base)
      [[ $# -ge 2 ]] || { echo "--base needs a ref" >&2; exit 2; }
      bases+=("$2")
      shift
      ;;
    --min-age-hours)
      [[ $# -ge 2 && "$2" =~ ^[0-9]+$ ]] || { echo "--min-age-hours needs a whole number" >&2; exit 2; }
      min_age_hours="$2"
      shift
      ;;
    -h|--help) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

if [[ ${#bases[@]} -eq 0 ]]; then
  bases=(origin/develop origin/main)
fi

log() { [[ $quiet -eq 1 ]] || printf '%s\n' "$*"; }

# Canonical, lower-cased real path (macOS file systems are case-insensitive).
canon() { (cd "$1" 2>/dev/null && pwd -P) | tr '[:upper:]' '[:lower:]'; }

common_dir="$(git rev-parse --path-format=absolute --git-common-dir)"

# One run at a time per repository; a second concurrent run just exits.
lock_dir="$common_dir/worktree-gc.lock"
# A lock left by a killed run is cleared after two hours.
if [[ -d "$lock_dir" ]] && [[ -n "$(find "$lock_dir" -maxdepth 0 -mmin +120 2>/dev/null)" ]]; then
  rmdir "$lock_dir" 2>/dev/null || true
fi
if ! mkdir "$lock_dir" 2>/dev/null; then
  log "worktree-gc: another run is in progress, skipping"
  exit 0
fi
trap 'rmdir "$lock_dir" 2>/dev/null || true' EXIT
main_root="$(cd "$common_dir/.." && pwd -P)"
git() { command git -C "$main_root" "$@"; }

if [[ $fetch -eq 1 ]]; then
  for b in "${bases[@]}"; do
    if [[ "$b" == */* ]]; then
      remote="${b%%/*}"
      git remote | grep -qxF "$remote" && git fetch -q "$remote" "${b#*/}" 2>/dev/null || true
    fi
  done
fi

valid_bases=()
for b in "${bases[@]}"; do
  if git rev-parse -q --verify "$b^{commit}" >/dev/null; then
    valid_bases+=("$b")
  else
    log "warning: base ref '$b' not found, ignoring it"
  fi
done
if [[ ${#valid_bases[@]} -eq 0 ]]; then
  echo "No valid base refs; nothing is safe to remove." >&2
  exit 1
fi

now="$(date +%s)"
# Creation time of a worktree: its `.git` file is written once by `git worktree add`.
created_at() {
  # GNU first: on Linux `stat -f` succeeds but prints filesystem info.
  local t
  t="$(stat -c %Y "$1/.git" 2>/dev/null || stat -f %m "$1/.git" 2>/dev/null || true)"
  [[ "$t" =~ ^[0-9]+$ ]] || t="$now"
  printf '%s' "$t"
}

# One `for-each-ref --merged` per base covers every branch tip; only detached
# worktrees need a per-commit `merge-base` check. This keeps runs over hundreds
# of worktrees fast.
merged_tips=""
for b in "${valid_bases[@]}"; do
  merged_tips+="$(git for-each-ref --merged "$b" --format="%(objectname) $b" refs/heads)"$'\n'
done

merged_into() {
  local sha="$1" branch="$2" b hit
  if [[ -n "$branch" ]]; then
    hit="$(grep -m1 "^$sha " <<<"$merged_tips" || true)"
    [[ -n "$hit" ]] || return 1
    printf '%s' "${hit#* }"
    return 0
  fi
  for b in "${valid_bases[@]}"; do
    if git merge-base --is-ancestor "$sha" "$b"; then
      printf '%s' "$b"
      return 0
    fi
  done
  return 1
}

# Parse `git worktree list --porcelain` into records of
# path, head sha, branch (or empty), locked flag, separated by US (\x1f), not tab:
# tab is IFS whitespace, so `read` would collapse an empty branch field.
sep=$'\x1f'
records="$(git worktree list --porcelain | awk -v s="$sep" '
  /^worktree / { path = substr($0, 10); head = ""; branch = ""; locked = 0 }
  /^HEAD /     { head = substr($0, 6) }
  /^branch /   { branch = substr($0, 8); sub("^refs/heads/", "", branch) }
  /^locked/    { locked = 1 }
  /^$/         { if (path != "") print path s head s branch s locked; path = "" }
  END          { if (path != "") print path s head s branch s locked }
')"

all_paths="$(printf '%s\n' "$records" | cut -d "$sep" -f1 | while read -r p; do canon "$p" || printf '%s\n' "$p" | tr '[:upper:]' '[:lower:]'; done)"
main_canon="$(canon "$main_root")"
here_canon="$(canon "$(command git rev-parse --show-toplevel 2>/dev/null || pwd)")"

removed=0
kept=0
branches_deleted=0

while IFS="$sep" read -r path head branch locked; do
  [[ -n "$path" ]] || continue
  p_canon="$(canon "$path" || true)"

  if [[ "$p_canon" == "$main_canon" ]]; then
    continue
  fi
  if [[ ! -d "$path" ]]; then
    continue # missing folders are handled by `git worktree prune` below
  fi
  label="${branch:-detached@${head:0:9}}"
  if [[ "$locked" == "1" ]]; then
    log "keep   $path ($label): locked"; kept=$((kept + 1)); continue
  fi
  if [[ "$p_canon" == "$here_canon" ]]; then
    log "keep   $path ($label): current worktree"; kept=$((kept + 1)); continue
  fi
  age_hours=$(( (now - $(created_at "$path")) / 3600 ))
  if [[ $age_hours -lt $min_age_hours ]]; then
    log "keep   $path ($label): created ${age_hours}h ago"; kept=$((kept + 1)); continue
  fi
  if ! base="$(merged_into "$head" "$branch")"; then
    log "keep   $path ($label): not merged"; kept=$((kept + 1)); continue
  fi
  if [[ -n "$(command git -C "$path" status --porcelain 2>/dev/null)" ]]; then
    log "keep   $path ($label): uncommitted changes"; kept=$((kept + 1)); continue
  fi
  if printf '%s\n' "$all_paths" | grep -qF "$p_canon/"; then
    log "keep   $path ($label): contains a nested worktree"; kept=$((kept + 1)); continue
  fi

  if [[ $dry_run -eq 1 ]]; then
    log "would remove $path ($label, merged into $base)"
    removed=$((removed + 1))
    continue
  fi
  if ! git worktree remove "$path"; then
    log "keep   $path ($label): git refused to remove it"; kept=$((kept + 1)); continue
  fi
  log "removed $path ($label, merged into $base)"
  removed=$((removed + 1))

  if [[ $keep_branches -eq 0 && -n "$branch" && "$branch" != "develop" && "$branch" != "main" ]]; then
    # Delete only if the branch still points at the commit we verified.
    if git update-ref -d "refs/heads/$branch" "$head" 2>/dev/null; then
      log "  deleted branch $branch"
      branches_deleted=$((branches_deleted + 1))
    fi
  fi
done <<< "$records"

[[ $dry_run -eq 1 ]] || git worktree prune

verb="removed"
[[ $dry_run -eq 1 ]] && verb="would remove"
log "worktree-gc: $verb $removed, kept $kept, deleted $branches_deleted local branches"
