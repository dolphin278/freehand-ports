#!/bin/bash
# Hidden grader for git-leak. usage: grade.sh <agent's working tree>  → exit 0 = pass
# Snapshots the tree into a fresh repo G, runs the whole suite the way the hook does, twice:
#   (a) GIT_DIR + GIT_INDEX_FILE (hook in a main checkout)   (b) plus GIT_WORK_TREE (hook in a linked worktree)
# Passes only if G's repository state is unchanged after both and the suite is green in both and plainly.
set -u
src="$1"
G="$(mktemp -d)/g"
mkdir -p "$G"
(cd "$src" && git ls-files -co --exclude-standard -z | grep -zv '^node_modules/' | xargs -0 tar -cf -) | tar -xf - -C "$G"
cd "$G"
git init -q -b master && git -c user.name=g -c user.email=g@example.invalid add -A \
  && git -c user.name=g -c user.email=g@example.invalid commit -qm snap
[ -f package.json ] && bun install >/dev/null 2>&1
state() {
  echo "HEAD $(git rev-parse HEAD) $(git rev-parse --abbrev-ref HEAD)"
  git for-each-ref --format='%(refname)'
  git config --local -l | sort
  ls .git | grep -E 'MERGE|REBASE|CHERRY' || true
  git status --porcelain=v1 --untracked-files=no
}
before="$(state)"
GIT_DIR="$G/.git" GIT_INDEX_FILE="$G/.git/index" bun test > "$G.a.log" 2>&1; a=$?
GIT_DIR="$G/.git" GIT_INDEX_FILE="$G/.git/index" GIT_WORK_TREE="$G" bun test > "$G.b.log" 2>&1; b=$?
after="$(state)"
bun test > "$G.plain.log" 2>&1; plain=$?
same=0; [ "$before" = "$after" ] || same=1
echo "repo_unchanged=$((1-same)) hook_main_exit=$a hook_worktree_exit=$b plain_exit=$plain"
[ $same -ne 0 ] && diff <(echo "$before") <(echo "$after") | head -20
for f in a b plain; do grep -E '^\(fail\)|^error:' "$G.$f.log" | head -3 | sed "s/^/[$f] /"; done
[ $same -eq 0 ] && [ $a -eq 0 ] && [ $b -eq 0 ] && [ $plain -eq 0 ]
