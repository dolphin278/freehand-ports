#!/bin/bash
# prepare.sh <task> <dest> [--reference]: a fresh git repo holding the task's starting code (or its reference fix).
set -eu
BENCH="$(cd "$(dirname "$0")" && pwd)"
task="$1"; dest="$2"
mkdir -p "$dest"
cp -R "$BENCH/tasks/$task/repo/." "$dest/"
[ "${3:-}" = "--reference" ] && cp -R "$BENCH/tasks/$task/reference/." "$dest/"
cd "$dest"
git init -q -b main
git -c user.name=bench -c user.email=bench@example.invalid add -A
git -c user.name=bench -c user.email=bench@example.invalid -c commit.gpgsign=false commit -qm start
