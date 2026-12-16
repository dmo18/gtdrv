#!/usr/bin/env bash
# Files changed by more than one branch since it left the integration
# candidate's base (default origin/south-beach/launch). Run before merging an
# agent branch so shared-file edits are flagged instead of overwritten.
# usage: scripts/qa/overlap.sh [--base <ref>] <branch> <branch> [...]
set -euo pipefail
base=origin/south-beach/launch
if [ "${1:-}" = "--base" ]; then base=$2; shift 2; fi
tmp=$(mktemp)
for b in "$@"; do
  mb=$(git merge-base "$base" "$b")
  git diff --name-only "$mb" "$b" | sed "s|^|$b\t|" >> "$tmp"
done
cut -f2 "$tmp" | sort | uniq -d | while read -r f; do
  printf '%s\t%s\n' "$f" "$(awk -F'\t' -v f="$f" '$2==f{print $1}' "$tmp" | paste -sd, -)"
done
rm -f "$tmp"
