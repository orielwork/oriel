#!/bin/sh
set -eu

git fetch --prune --quiet origin

current=$(git branch --show-current)

git for-each-ref --format='%(refname:short) %(upstream:track)' refs/heads |
  while read -r branch track; do
    [ "$track" = "[gone]" ] || continue
    if [ "$branch" = "$current" ]; then
      echo "kept $branch: checked out; switch to develop and run this again"
    elif git merge-base --is-ancestor "$branch" origin/develop; then
      git branch -D "$branch"
    else
      echo "kept $branch: its remote is gone but it has commits develop doesn't"
    fi
  done
