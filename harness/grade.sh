#!/usr/bin/env bash
# Runs a case's hidden test against a workspace repo and prints PASS or FAIL.
#   PASS = the hidden test passes on the code as it is now (bug absent / fixed)
#   FAIL = the hidden test fails (the bug is still there)
# The hidden files are copied in, run, and removed again.
#
# usage: harness/grade.sh <case-id> <workspace-repo>
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
case_id="${1:?case id}"
repo="$(cd "${2:?workspace repo}" && pwd)"
key="$here/answer-key/$case_id"
manifest="$here/answer-key/manifest.json"
[ -d "$key" ] || { echo "no answer key for $case_id" >&2; exit 2; }

read_field() { node -e "const m=require(process.argv[1]); const c=m.cases.find(c=>c.id===process.argv[2]); const v=c[process.argv[3]]; console.log(Array.isArray(v)?v.join('\n'):v)" "$manifest" "$case_id" "$1"; }
hidden_dir="$(read_field hidden_dir)"
cmd="$(read_field hidden_cmd)"

copied=()
for f in "$key"/hidden/*; do
  target="$repo/$hidden_dir/$(basename "$f")"
  mkdir -p "$(dirname "$target")"
  cp "$f" "$target"
  copied+=("$target")
done
cleanup() { rm -f "${copied[@]}"; rmdir "$repo/$hidden_dir" 2>/dev/null || true; }
trap cleanup EXIT

log="$(mktemp)"
if (cd "$repo" && bash -c "$cmd") >"$log" 2>&1; then
  echo "PASS $case_id"
else
  echo "FAIL $case_id"
  [ -n "${BENCH_VERBOSE:-}" ] && tail -n 200 "$log"
fi
rm -f "$log"
