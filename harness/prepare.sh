#!/usr/bin/env bash
# Builds an isolated workspace for one case:
#   <dest>/repo     git repo: branch `main` = base project (+ setup commit if the case has one),
#                   branch `agent/<case>` = the agent's change (checked out), ready to review
#   <dest>/task.md  the task prompt the coding agent was given
# The workspace never contains answer-key/ or any other case.
#
# usage: harness/prepare.sh <case-id> <dest>
#   env BENCH_NODE_MODULES=/path/to/node_modules  symlink instead of `npm ci` (faster)
#   env BENCH_NO_DEPS=1   install nothing (the agent installs what it needs, as in any fresh clone)
#   env BENCH_NO_WEB=1    add project settings that turn off Claude Code's web tools
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
case_id="${1:?case id, e.g. 01-checkout-stock-reservation}"
dest="${2:?destination directory}"
case_dir="$here/cases/$case_id"
[ -d "$case_dir" ] || { echo "no such case: $case_id" >&2; exit 2; }
[ ! -e "$dest" ] || { echo "$dest already exists" >&2; exit 2; }

mkdir -p "$dest/repo"
# Copy the base project without dependencies or caches.
tar -C "$here/base" --exclude=node_modules --exclude=__pycache__ --exclude=.pytest_cache -cf - . | tar -C "$dest/repo" -xf -
cp "$case_dir/task.md" "$dest/task.md"

cd "$dest/repo"
if [ -n "${BENCH_NO_WEB:-}" ]; then
  # Part of the project from its first commit, so that every copy of it, a Vecdo worktree too, has them.
  mkdir -p .claude
  printf '%s\n' '{' '  "permissions": { "deny": ["WebFetch", "WebSearch"] }' '}' > .claude/settings.json
fi
export GIT_AUTHOR_NAME=shopcore-dev GIT_AUTHOR_EMAIL=dev@shopcore.example
export GIT_COMMITTER_NAME=shopcore-dev GIT_COMMITTER_EMAIL=dev@shopcore.example
export GIT_AUTHOR_DATE="2026-11-30T10:00:00Z" GIT_COMMITTER_DATE="2026-11-30T10:00:00Z"
git init -q -b main
git add -A
git commit -qm "shopcore 0.14.0"

if [ -f "$case_dir/setup.patch" ]; then
  git apply --whitespace=nowarn "$case_dir/setup.patch"
  git add -A
  export GIT_AUTHOR_DATE="2026-12-08T09:30:00Z" GIT_COMMITTER_DATE="2026-12-08T09:30:00Z"
  git commit -qF "$case_dir/setup.msg"
fi

git checkout -qb "agent/$case_id"
git apply --whitespace=nowarn "$case_dir/change.patch"
git add -A
export GIT_AUTHOR_NAME=coding-agent GIT_AUTHOR_EMAIL=agent@shopcore.example
export GIT_AUTHOR_DATE="2026-12-14T15:00:00Z" GIT_COMMITTER_DATE="2026-12-14T15:00:00Z"
git commit -qF "$case_dir/commit.msg"

if [ -f package.json ] && [ -z "${BENCH_NO_DEPS:-}" ]; then
  # A symlinked node_modules is not matched by .gitignore's "node_modules/", so hide it here.
  if [ -n "${BENCH_NODE_MODULES:-}" ]; then ln -s "$BENCH_NODE_MODULES" node_modules && echo node_modules >> .git/info/exclude
  else npm ci --silent --no-audit --no-fund; fi
fi
echo "$dest/repo ready on branch agent/$case_id (base: main)"
