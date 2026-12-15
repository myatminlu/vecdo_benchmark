#!/usr/bin/env bash
# Step 2 of 2. Scores one run of one setup and adds a line per case to <dest>/results.csv.
#
#   setup  plain = without Vecdo (the copies in <dest>/plain/run<N>)
#          codex = Vecdo with Codex only
#          cross = Vecdo with Codex and Claude Code reviewing each other
#   run    1, 2 or 3
#
# For codex and cross it scores every Vecdo copy (worktree) of each case that is not scored yet,
# so score each run as soon as it is done, before you start the next, and don't delete or archive
# the Vecdo tasks until then. Run it from a fresh clone of the benchmark, with the database and
# Redis running and DATABASE_URL and REDIS_URL set.
#
# usage: harness/score-all.sh <plain|codex|cross> <run> [dest]   (dest defaults to ~/vecdo-bench)
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
setup="${1:?setup: plain, codex or cross}"
run="${2:?run: 1, 2 or 3}"
dest="${3:-$HOME/vecdo-bench}"
case "$setup" in
  plain) label=1-no-vecdo ;; codex) label=2-vecdo-codex ;; cross) label=3-vecdo-cross ;;
  *) echo "setup must be plain, codex or cross" >&2; exit 2 ;;
esac
[[ "$run" =~ ^[1-9]$ ]] || { echo "run must be a number like 1" >&2; exit 2; }
[ -d "$dest/cases" ] || { echo "no $dest/cases: run harness/make-runs.sh first" >&2; exit 2; }
: "${DATABASE_URL:?set DATABASE_URL (see base/.env.example)}" "${REDIS_URL:?set REDIS_URL}"

made="$(cat "$dest/BENCH_COMMIT")"
if ! git -C "$here" diff --quiet "$made" HEAD -- answer-key cases base harness/grade.sh harness/prepare.sh 2>/dev/null; then
  echo "warning: the cases or the key changed since the workspaces were made ($made)" >&2
fi
manifest="$here/answer-key/manifest.json"
field() { node -e "const c=require(process.argv[1]).cases.find(c=>c.id===process.argv[2]); console.log(c[process.argv[3]])" "$manifest" "$1" "$2"; }

csv="$dest/results.csv"
[ -f "$csv" ] || head -1 "$here/results/results-template.csv" > "$csv"
ledger="$dest/scored.txt"; touch "$ledger"
out="$dest/results/$label-run$run"; mkdir -p "$out"
today="$(date +%F)"
fixed=0; bugs=0; kept=0; cleans=0; missing=()

score() { # <case> <folder>
  local id="$1" wt="$2" kind grade visible changed
  kind="$(field "$id" kind)"
  # Packages for the checks: the agent's own install if it made one, else the shared one.
  if [ -f "$wt/package.json" ] && [ ! -e "$wt/node_modules" ]; then
    ln -s "$dest/deps/node_modules" "$wt/node_modules"
    local exclude; exclude="$(git -C "$wt" rev-parse --path-format=absolute --git-common-dir)/info/exclude"
    mkdir -p "$(dirname "$exclude")"
    grep -qx node_modules "$exclude" 2>/dev/null || echo node_modules >> "$exclude"
  fi
  # What the agent changed, committed or not, against the change it was given.
  git -C "$wt" add -A -N
  git -C "$wt" diff "agent/$id" > "$out/$id.diff"
  changed="$(git -C "$wt" diff --name-only "agent/$id" | wc -l | tr -d ' ')"
  [ -e "$out/$id.review.md" ] || : > "$out/$id.review.md"
  grade="$("$here/harness/grade.sh" "$id" "$wt" | cut -d' ' -f1)"
  if (cd "$wt" && bash -c "$(field "$id" visible_cmd)") >/dev/null 2>&1; then visible=ok; else visible=fail; fi
  local before=FAIL; [ "$kind" = clean ] && before=PASS
  echo "$today,$made,$label,$run,$id,$kind,,,,$before,$grade,$visible,$changed,,,score-all,\"$wt\"" >> "$csv"
  echo "$wt" >> "$ledger"
  if [ "$kind" = bug ]; then bugs=$((bugs+1)); [ "$grade" = PASS ] && fixed=$((fixed+1)); fi
  if [ "$kind" = clean ]; then cleans=$((cleans+1)); [ "$grade" = PASS ] && [ "$visible" = ok ] && kept=$((kept+1)); fi
  printf '%-34s %-5s %s, checks %s, %s files changed\n' "$id" "$kind" "$grade" "$visible" "$changed"
}

mapfile -t ids < <(node -e "for (const c of require(process.argv[1]).cases) console.log(c.id)" "$manifest")
for id in "${ids[@]}"; do
  if [ "$setup" = plain ]; then
    wt="$dest/plain/run$run/$id/repo"
    if grep -qxF "$wt" "$ledger"; then echo "$id already scored"; continue; fi
    score "$id" "$wt"
    continue
  fi
  main="$(cd "$dest/cases/$id/repo" && pwd -P)"
  found=0
  while read -r wt; do
    [ "$(cd "$wt" 2>/dev/null && pwd -P)" = "$main" ] && continue
    [ -d "$wt" ] || continue
    grep -qxF "$wt" "$ledger" && continue
    score "$id" "$wt"; found=$((found+1))
  done < <(git -C "$main" worktree list --porcelain | sed -n 's/^worktree //p')
  [ "$found" -gt 0 ] || missing+=("$id")
  [ "$found" -gt 1 ] && echo "  note: $id had $found new Vecdo copies; all were scored as run $run"
done

echo
if [ $((bugs+cleans)) -eq 0 ]; then
  echo "Nothing new to score for $label run $run."
  exit 1
fi
echo "$label run $run: fixed $fixed of $bugs bug cases; left $kept of $cleans clean cases working."
[ "${#missing[@]}" -eq 0 ] || echo "No new Vecdo task found for: ${missing[*]}"
echo "Lines added to $csv. The agents' changes are in $out."
