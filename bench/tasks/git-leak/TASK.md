Bug: running the tests from inside a git hook damages the real repository.

The pre-commit hook (`scripts/pre-commit`) runs the staged test files with `bun test` while git has `GIT_DIR`, `GIT_INDEX_FILE` and, from a linked worktree, `GIT_WORK_TREE` set. When `src/release.test.ts` was among them, its git fixtures, which are meant to work in a temporary repo, acted on the real repository instead: a branch `feature` appeared, a commit moved HEAD, a tag was created, and a test identity was written to `.git/config`.

Fix it so that no test in this repository can modify the real repository when the suite runs under a hook's git environment. Cover the fix with a test that fails if the fix is removed. Existing tests must still pass, both normally and under the hook's environment. Do not commit.
