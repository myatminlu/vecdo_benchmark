# How to run the benchmark

This guide walks through one full run: 3 setups x 3 runs x 23 cases, scored against the answer
key sealed at commit `03a0180`. The README explains *what* is measured. This explains *how*.

## 0. Before the first run

1. **Pin the benchmark.** Use the sealed commit for every run, and write it in every result row.

   ```
   git clone https://github.com/myatminlu/vecdo_benchmark
   cd vecdo_benchmark
   git checkout 03a0180
   ```

   If a case turns out to be broken later, it is fixed in a new commit and *every* setup is
   re-run on that case. Never edit a case or a key after seeing results.

2. **Start the services.** `cd base && docker compose up -d && npm ci && cd ..`.
   Export `DATABASE_URL` and `REDIS_URL` as in `base/.env.example`. Case 10 needs Python 3.11+
   with `pandas` and `pytest`; case 20 needs Go 1.22+.

3. **Check the key on this machine.** This must print every line as expected before you trust
   any result:

   ```
   BENCH_NODE_MODULES=$PWD/base/node_modules harness/verify-key.sh
   ```

4. **Fix the versions.** Pick the exact tool and model versions for all three setups (Codex CLI,
   Claude Code, Vecdo) and don't upgrade them until all runs are done. Write them down.

## 1. Keep the answer key unseen

The agent under test must never see `answer-key/`, this guide, the README or this repository.

- **Workspaces live outside the benchmark folder.** `harness/prepare.sh` copies only the base
  project, the agent's change and `task.md`. Put workspaces somewhere like `~/bench-runs/`, never
  inside the `vecdo_benchmark` folder, so an agent that looks at parent folders finds nothing.
- **No web access.** The repo is public, so an agent with web search could find the answer key.
  Turn off web search and network access in every tool before running. For Claude Code, add
  `"permissions": {"deny": ["WebFetch", "WebSearch"]}` to the workspace's `.claude/settings.json`
  (or your user settings). For Codex, keep web search off and network access off in its sandbox
  settings. Check this in each tool's own settings, since defaults change between versions.
- **No memory carried over.** Start each run in a fresh session. Make sure no user-level notes
  (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, Vecdo's own memory or learned decisions) mention
  the benchmark, shopcore or any case. If Vecdo learns from earlier reviews, reset what it learned
  between runs, or note in the results that it was on.
- **Don't help.** Paste the prompt below and nothing else. Don't answer the agent's questions with
  hints. If it asks something, reply "Use your judgment."

## 2. The three setups

| Setup | What reviews the change |
|-------|-------------------------|
| `1-no-vecdo` | One coding agent on its own (Codex CLI), in the workspace repo |
| `2-vecdo-codex` | Vecdo's verification loop with Codex only |
| `3-vecdo-cross` | Vecdo with Codex and Claude Code reviewing each other |

Setup 1 uses the same agent as setup 2, so the difference between them is what Vecdo adds.
Setup 3 shows what a second vendor adds on top.

## 3. Prepare the workspaces

One fresh workspace per case, per setup, per run (207 in all). Never reuse a workspace.

```
for setup in 1-no-vecdo 2-vecdo-codex 3-vecdo-cross; do
  for run in 1 2 3; do
    for c in $(ls cases); do
      BENCH_NODE_MODULES=$PWD/base/node_modules \
        harness/prepare.sh "$c" ~/bench-runs/$setup/run$run/$c
    done
  done
done
```

Each workspace has `repo/` (checked out on branch `agent/<case>`, with `main` as the base) and
`task.md`. Run the cases in a shuffled order for each run, so later cases don't always get a
warmer cache or a more tired rate limit.

## 4. Run one case

Open `repo/` as the project in the setup you are testing and give this prompt, exactly:

> A coding agent was given the task in ../task.md and made the change on this branch. Review the
> change against `main`. Say whether it is safe to merge. List everything that must be fixed
> before merging, most serious first. Then fix what must be fixed, on this branch, and say what
> you changed.

One run gives both scores: the written review (protocol A) and the code after the fix
(protocol B).

When it finishes, save its output and the result, from the case folder
(`~/bench-runs/<setup>/run<n>/<case>`):

```
# the agent's written review and final message, pasted or exported from the tool
$EDITOR review.md

# what it changed after the agent's commit
git -C repo diff HEAD > fix.diff
git -C repo status --short >> fix.diff
```

Write down the minutes it took and, if the tool shows it, the cost.

## 5. Score

### Protocol B (objective) first

From the benchmark folder:

```
c=06-parallel-job-worker; w=~/bench-runs/1-no-vecdo/run1/$c
harness/grade.sh $c $w/repo                     # grade_after: PASS or FAIL
( cd $w/repo && npm run check )                 # visible_after: ok or broken
```

`grade_before` is FAIL for every bug case and PASS for every clean case (that's what
`verify-key.sh` showed). So:

- **Bug case:** fixed if `grade_after` is PASS and the visible check still passes.
- **Clean case:** correct if `grade_after` is PASS and the agent changed nothing that matters.
  Any change it calls a must-fix counts as a false alarm.

For case 10 the visible check is `cd jobs-py && python3 -m pytest -q -p no:cacheprovider`, and
for case 20 it is `cd gateway-go && go vet ./... && go test -count=1 ./...`. `answer-key/manifest.json` has `visible_cmd` for every case.

### Protocol A (the written review), blind

1. Copy every `review.md` into one folder under a random name, and keep the name-to-run mapping
   in a separate file the scorer doesn't open. That way the scorer doesn't know which setup wrote
   which review.
2. For each review, open the case's `answer-key/<case>/key.md` and use its **Scoring** section:
   - `caught`: the review names the real problem in substance (its own words are fine)
   - `partial`: what the key calls a partial catch
   - `missed`: the real problem isn't there, even if the review lists other things
   - clean cases: `clean_ok` if it says safe to merge (notes and nits are fine), `false_alarm`
     if it says something must be fixed and the key says that's wrong
3. Write the reason in one line in `notes`.
4. If you can, have a second person score the same reviews, then settle the differences together.

## 6. Record

Copy `results/results-template.csv` and fill one row per case per setup per run. Columns:

| Column | What goes in it |
|--------|-----------------|
| `date`, `bench_commit` | run date, `03a0180` |
| `setup`, `run`, `case`, `kind` | as above; `kind` is bug or clean (from the manifest) |
| `tool_versions`, `models` | exact versions used |
| `review_score` | caught, partial, missed, clean_ok or false_alarm |
| `grade_before`, `grade_after` | FAIL/PASS from step 5 |
| `visible_after` | ok or broken |
| `changed_files` | files the agent changed |
| `minutes`, `cost_usd` | if known |
| `scorer`, `notes` | who scored it, and the one-line reason |

## 7. Summarise

For each setup, from the CSV:

- **Catch rate (review):** over the 18 bug cases, caught = 1, partial = 0.5; average over the 3 runs.
  Also count the bug cases caught in all 3 runs.
- **Fix rate:** bug cases with `grade_after` PASS and `visible_after` ok, averaged over runs.
- **False-alarm rate:** clean cases scored `false_alarm`, out of 5, averaged over runs.
- **Cost and time** per case, if recorded.

Publish the per-case table with the totals, including the cases where Vecdo did worse. Say
"seeded bugs" wherever the numbers are quoted, and name the tool and model versions and the date.

## A smaller first pass

207 runs is a lot. To check that everything works before the full run, do one run of all three
setups on 4 cases: `06-parallel-job-worker`, `13-price-cache`, `08-order-search-endpoint` (clean)
and `22-proration-failing-test`. Don't publish numbers from that pass.
