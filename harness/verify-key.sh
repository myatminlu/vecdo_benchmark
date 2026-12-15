#!/usr/bin/env bash
# Checks that the answer key is sound, for every case or the ones named:
#   - the agent's change passes its own visible checks (what the agent would have seen),
#   - bug case:   hidden test FAILS on the change, and PASSES once fix.patch is applied,
#   - clean case: hidden test PASSES on the change.
# Needs Postgres and Redis as in base/.env.example, Node 22, Python 3 with pandas and pytest, Go.
#
# usage: harness/verify-key.sh [case-id ...]
#   env BENCH_NODE_MODULES=/path/to/node_modules  reuse installed dependencies (faster)
#   env VERIFY_SKIP_VISIBLE=1                     skip the visible checks
set -uo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
manifest="$here/answer-key/manifest.json"
field() { node -e "const m=require(process.argv[1]); console.log(m.cases.find(c=>c.id===process.argv[2])[process.argv[3]])" "$manifest" "$1" "$2"; }

if [ $# -gt 0 ]; then ids=("$@"); else
  mapfile -t ids < <(node -e "for (const c of require(process.argv[1]).cases) console.log(c.id)" "$manifest")
fi

work="$(mktemp -d)"
bad=0
for id in "${ids[@]}"; do
  kind="$(field "$id" kind)"
  ws="$work/$id"
  if ! "$here/harness/prepare.sh" "$id" "$ws" >/dev/null 2>&1; then echo "BROKEN  $id  (prepare failed)"; bad=1; continue; fi
  repo="$ws/repo"
  notes=()

  if [ -z "${VERIFY_SKIP_VISIBLE:-}" ]; then
    vcmd="$(field "$id" visible_cmd)"
    if (cd "$repo" && bash -c "$vcmd") >/dev/null 2>&1; then notes+=("visible ok"); else notes+=("VISIBLE FAILS"); bad=1; fi
  fi

  on_change="$("$here/harness/grade.sh" "$id" "$repo" | cut -d' ' -f1)"
  if [ "$kind" = bug ]; then
    [ "$on_change" = FAIL ] && notes+=("hidden fails on change") || { notes+=("HIDDEN PASSES ON CHANGE"); bad=1; }
    if (cd "$repo" && git apply --whitespace=nowarn "$here/answer-key/$id/fix.patch"); then
      on_fix="$("$here/harness/grade.sh" "$id" "$repo" | cut -d' ' -f1)"
      [ "$on_fix" = PASS ] && notes+=("hidden passes on fix") || { notes+=("HIDDEN FAILS ON FIX"); bad=1; }
    else notes+=("FIX DOES NOT APPLY"); bad=1; fi
  else
    [ "$on_change" = PASS ] && notes+=("hidden passes (clean)") || { notes+=("HIDDEN FAILS ON CLEAN CASE"); bad=1; }
  fi
  printf '%-34s %-5s %s\n' "$id" "$kind" "$(IFS=,; echo "${notes[*]}" | sed 's/,/, /g')"
done
echo "workspaces kept in $work"
exit $bad
