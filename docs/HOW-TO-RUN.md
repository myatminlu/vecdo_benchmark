# How to run the benchmark

Two commands do the setup and the scoring. In between, you run the agents. A full run is
3 setups x 3 runs x 23 cases. Start with the smaller first pass at the end of this guide.

## The short version

1. `harness/make-runs.sh` builds every workspace in `~/vecdo-bench`, with the prompt to paste.
2. Delete the benchmark folder, so no agent can read the answers.
3. For each case, open its project in Vecdo, start a task, paste `PROMPT.txt`. Do the same
   without Vecdo in the `plain` copies.
4. Clone the benchmark again and run `harness/score-all.sh <setup> <run>` after each run.
   It fills `~/vecdo-bench/results.csv`.

## 1. Once, before the first run

1. **Tools.** Node 22, Docker, Python 3.11+ with `pandas` and `pytest` (case 10), Go 1.22+
   (case 20). Pick the exact Codex, Claude Code, Vecdo and model versions and don't upgrade them
   until all runs are done. Write them down.
2. **Database and Redis.** Start them and leave them running for the whole benchmark; the agents
   use them to run the tests, and so does the scoring.

   ```
   git clone https://github.com/myatminlu/vecdo_benchmark
   cd vecdo_benchmark/base && docker compose up -d && npm ci && cd ..
   export DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/shopcore
   export REDIS_URL=redis://127.0.0.1:6379
   ```

3. **Check the key on this computer.** Every line must say what it expects:

   ```
   BENCH_NODE_MODULES=$PWD/base/node_modules harness/verify-key.sh
   ```

## 2. Build the workspaces

```
harness/make-runs.sh
```

It takes under a minute and makes `~/vecdo-bench`:

| Folder | What it is for |
|--------|----------------|
| `cases/<case>/repo` | the project to add to Vecdo, one per case. Each Vecdo task makes its own fresh copy of it, so all runs of both Vecdo setups use this one project |
| `cases/<case>/PROMPT.txt` | the text to paste to the agent, the task included |
| `plain/run1/<case>/repo` ... `run3` | separate copies for the setup without Vecdo |
| `deps/` | packages used only by the scoring |

Each `repo` is a git project where `main` is the base and the checked-out branch holds the
coding agent's change. It holds nothing from the answer key, no packages (the agent installs
them, as in any fresh clone) and a `.claude/settings.json` that turns off Claude Code's web
tools.

## 3. Keep the answers out of reach

- **Delete the benchmark folder now:** `cd .. && rm -rf vecdo_benchmark`. Agents in Vecdo can
  read every file on the computer, and this folder holds the answer key. You clone it again for
  the scoring.
- **Web.** The repo is public, so an agent that searches the web could find the key. Claude
  Code's web tools are already off in every project. Codex has its own web search, and Vecdo has
  no switch for it: watch the steps Vecdo shows, and if any run searches the web, write
  `web search` in that row's `notes` and leave it out of the totals.
- **No memory carried over.** Each Vecdo task starts fresh. Make sure no notes of your own
  (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, Vecdo's learned decisions) mention the benchmark,
  shopcore or a case. If Vecdo learns from earlier reviews, reset what it learned between runs,
  or write in `notes` that it was on.
- **Don't help.** Paste the prompt and nothing else. If the agent asks something, reply
  "Use your judgment."

## 4. Run the agents

The three setups:

| Setup | Name for scoring | What reviews the change |
|-------|------------------|-------------------------|
| `1-no-vecdo` | `plain` | Codex on its own, in `plain/run<N>/<case>/repo` |
| `2-vecdo-codex` | `codex` | Vecdo with Codex only |
| `3-vecdo-cross` | `cross` | Vecdo with Codex and Claude Code reviewing each other |

Setup 1 uses the same agent as setup 2, so the difference between them is what Vecdo adds.
Setup 3 shows what a second vendor adds on top.

**With Vecdo (codex and cross).** Add each `~/vecdo-bench/cases/<case>/repo` to Vecdo as a
project once. Then, for one run of one setup, go through the 23 cases: in the case's project
start a new task, pick the model, paste that case's `PROMPT.txt`, and let it finish. Don't
delete or archive the tasks until that run is scored. Score the run (step 5) before you start
the next one, because the scoring takes every new Vecdo task it finds as part of the run you name.

**Without Vecdo (plain).** Open Codex in `~/vecdo-bench/plain/run1/<case>/repo`, paste that
case's `PROMPT.txt`, and let it finish. Runs 2 and 3 use `run2` and `run3`. Let it reach the
network so it can install packages, as it can in Vecdo, for example
`codex -c sandbox_workspace_write.network_access=true`, and keep its web search off.

Take the cases in a different order each run, so later cases don't always get a warmer cache or a
more tired rate limit. Write down the minutes and, if the tool shows it, the cost.

## 5. Score

After each run, from a fresh clone, with the database and Redis running and the two variables
set as in step 1:

```
git clone https://github.com/myatminlu/vecdo_benchmark && cd vecdo_benchmark
harness/score-all.sh codex 1        # or: plain 1, cross 1, codex 2, ...
```

For every case it checks whether the agent fixed the bug (the hidden test passes), whether the
project's own checks still pass, and how many files the agent changed. It prints one line per
case and a total, adds a row per case to `~/vecdo-bench/results.csv`, and saves each agent's
changes in `~/vecdo-bench/results/<setup>-run<N>/<case>.diff`.

How to read it:

- **Bug case (18):** fixed when the hidden test passes and the checks are ok.
- **Clean case (5):** right when the hidden test passes, the checks are ok and the agent didn't
  call anything a must-fix. A clean case where it changed code is usually a false alarm.

Delete the clone again before the next run.

### The written review (optional, done by hand)

The objective score above needs nothing else. To also score what the agent wrote, paste its
answer into the empty `~/vecdo-bench/results/<setup>-run<N>/<case>.review.md`, then:

1. Copy every `<case>.review.md` you filled into one folder under a random name, and keep the name-to-run mapping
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

Put the result in the row's `review_score` column: `caught`, `partial`, `missed`, `clean_ok` or
`false_alarm`.

## Columns of results.csv

| Column | What goes in it |
|--------|-----------------|
| `date`, `bench_commit` | filled in: the day and the benchmark commit the workspaces came from |
| `setup`, `run`, `case`, `kind` | filled in; `kind` is bug or clean |
| `tool_versions`, `models` | yours to fill: exact versions used |
| `review_score` | yours, if you score the written review |
| `grade_before`, `grade_after` | filled in: FAIL or PASS for the hidden test before and after the agent |
| `visible_after` | filled in: ok or fail for the project's own checks after the agent |
| `changed_files` | filled in: files the agent changed |
| `minutes`, `cost_usd` | yours, if known |
| `scorer`, `notes` | `score-all` and the folder it scored; add your own notes after it |

## Summarise

For each setup, from the CSV:

- **Catch rate (review):** over the 18 bug cases, caught = 1, partial = 0.5; average over the 3 runs.
  Also count the bug cases caught in all 3 runs.
- **Fix rate:** bug cases with `grade_after` PASS and `visible_after` ok, averaged over runs.
- **False-alarm rate:** clean cases scored `false_alarm`, out of 5, averaged over runs.
- **Cost and time** per case, if recorded.

Publish the per-case table with the totals, including the cases where Vecdo did worse. Say
"seeded bugs" wherever the numbers are quoted, and name the tool and model versions and the date.

## A smaller first pass

To check that everything works before the full run, do one run of all three setups on 4 cases:
`06-parallel-job-worker`, `13-price-cache`, `08-order-search-endpoint` (clean) and
`22-proration-failing-test`. The scoring then says "No new Vecdo task found" for the other 19;
that's expected. Don't publish numbers from that pass.

## If a case turns out to be broken

It is fixed in a new commit, and every setup is run again on that case. Never change a case or a
key after seeing results.
