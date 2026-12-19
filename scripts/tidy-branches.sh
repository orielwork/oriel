#!/bin/sh
set -eu

# In a fork, origin is the contributor's copy and its develop never receives merged work,
# so merges are checked against the project's develop on upstream.
project=origin
if git remote get-url upstream >/dev/null 2>&1; then
  project=upstream
  git fetch --quiet upstream develop
fi
git fetch --prune --quiet origin

if ! git rev-parse --verify --quiet "$project/develop" >/dev/null; then
  echo "tidy-branches: $project/develop not found; fetch it and run this again" >&2
  exit 1
fi

current=$(git branch --show-current)

git for-each-ref --format='%(refname:short) %(upstream:track)' refs/heads |
  while read -r branch track; do
    [ "$track" = "[gone]" ] || continue
    if [ "$branch" = "$current" ]; then
      echo "kept $branch: checked out; switch to develop and run this again"
    elif git merge-base --is-ancestor "$branch" "$project/develop"; then
      git branch -D "$branch" || echo "kept $branch: git refused to delete it (checked out in another worktree?)"
    else
      echo "kept $branch: its remote is gone but it has commits $project/develop doesn't"
    fi
  done
