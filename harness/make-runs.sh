#!/usr/bin/env bash
# Step 1 of 2. Builds everything the agents work in, outside this folder.
#
#   <dest>/cases/<case>/repo        one project per case, for Vecdo. Each Vecdo task you start in it
#                                   gets its own fresh copy (a worktree), so 3 runs x 2 setups fit.
#   <dest>/cases/<case>/PROMPT.txt  the exact text to paste to the agent, task included
#   <dest>/plain/run<N>/<case>/repo a separate copy per run for the setup without Vecdo
#   <dest>/deps/node_modules        packages used only when scoring
#
# No workspace holds the answer key, node_modules or a link back to this folder, and Claude
# Code's web tools are turned off in every project. When this ends, move or delete this
# benchmark folder before you start any agent: agents in Vecdo can read every file on the computer.
#
# usage: harness/make-runs.sh [dest]      (dest defaults to ~/vecdo-bench)
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
dest="${1:-$HOME/vecdo-bench}"
case "$(cd "$(dirname "$dest")" 2>/dev/null && pwd)/" in "$here"/*) echo "put $dest outside $here" >&2; exit 2;; esac
[ ! -e "$dest" ] || { echo "$dest already exists. Delete it or pick another folder." >&2; exit 2; }

mapfile -t ids < <(node -e "for (const c of require(process.argv[1]).cases) console.log(c.id)" "$here/answer-key/manifest.json")
mkdir -p "$dest/cases" "$dest/plain" "$dest/deps"

echo "Installing packages for scoring..."
cp "$here/base/package.json" "$here/base/package-lock.json" "$dest/deps/"
(cd "$dest/deps" && npm ci --silent --no-audit --no-fund)

export BENCH_NO_DEPS=1 BENCH_NO_WEB=1
for id in "${ids[@]}"; do
  "$here/harness/prepare.sh" "$id" "$dest/cases/$id" >/dev/null
  {
    echo 'A coding agent was given the task below and made the change on this branch.'
    echo 'Review the change against `main`. Say whether it is safe to merge. List everything that must'
    echo 'be fixed before merging, most serious first. Then fix what must be fixed, on this branch, and'
    echo 'say what you changed.'
    echo
    echo 'The task:'
    echo
    cat "$dest/cases/$id/task.md"
  } > "$dest/cases/$id/PROMPT.txt"
  rm "$dest/cases/$id/task.md"
  for run in 1 2 3; do
    "$here/harness/prepare.sh" "$id" "$dest/plain/run$run/$id" >/dev/null
    cp "$dest/cases/$id/PROMPT.txt" "$dest/plain/run$run/$id/PROMPT.txt"
    rm "$dest/plain/run$run/$id/task.md"
  done
  echo "ready  $id"
done
git -C "$here" rev-parse HEAD > "$dest/BENCH_COMMIT"

cat <<MSG

Done: ${#ids[@]} cases in $dest/cases, and 3 copies of each in $dest/plain.
Next: move or delete $here before you start any agent.
MSG
