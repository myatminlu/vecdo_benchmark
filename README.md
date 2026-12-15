# vecdo_benchmark

A benchmark for one question: **when a coding agent hands you a change, does your review setup
catch what's wrong with it before you merge?**

It has 23 cases. Each is a realistic task given to a coding agent, and the change the agent made.
18 changes contain a bug of the kind that passes CI and code review and then fails in production.
5 changes are correct, and are there to count false alarms. Every case has a hidden test that
decides objectively whether the bug is there.

The bugs are **seeded**: written on purpose for this benchmark (see [Honesty](#honesty)). They are
modelled on failures that real teams ship: oversold stock under concurrent checkouts, double
webhook processing, events published before commit, cursor pagination that silently drops rows
because of microsecond truncation, connection-pool deadlocks, rounding that e-invoicing rejects,
DST-shifted reports, look-ahead in FX rates, CDN cache leaks, cross-tenant cache keys, SSRF,
column renames that break rolling deploys, retries that double-bill, N+1 under load, per-process
rate limits, goroutine leaks, an agent "fixing" CI by editing the test, and a CSV feature that
breaks on Windows and Excel.

## Layout

```
base/                  shopcore: a multi-tenant commerce and billing backend
                       (TypeScript/Fastify/Postgres/Redis, plus a Python data job and a Go gateway)
cases/NN-slug/         what the agent under test sees
  task.md              the task the coding agent was given
  setup.patch          (case 22 only) a teammate's commit on main before the task
  change.patch         the coding agent's change
  commit.msg           its commit message
answer-key/            NEVER give this to the agent under test
  manifest.json        kind (bug/clean), category, how to run the hidden test
  NN-slug/key.md       what's wrong, how to detect it, what a fix looks like, how to score
  NN-slug/hidden/      the hidden test
  NN-slug/fix.patch    a reference fix (bug cases)
harness/
  prepare.sh           builds a workspace for one case
  grade.sh             runs the hidden test against a workspace: PASS or FAIL
  verify-key.sh        checks the whole answer key (see below)
```

## Cases

| # | Case | Area |
|---|------|------|
| 01 | checkout-stock-reservation | concurrency |
| 02 | payment-webhooks | concurrency, idempotency |
| 03 | job-queue-claiming | concurrency (clean) |
| 04 | order-created-event | dual write |
| 05 | orders-cursor-pagination | precision, keyset pagination |
| 06 | parallel-job-worker | connection-pool deadlock |
| 07 | invoice-line-allocation | money rounding |
| 08 | order-search-endpoint | security (clean) |
| 09 | local-time-daily-report | time zones, DST |
| 10 | fx-conversion-job | look-ahead (Python/pandas) |
| 11 | invoice-pdf-download | shared-cache data leak |
| 12 | db-module-refactor | large mechanical diff (clean) |
| 13 | price-cache | cross-tenant cache key |
| 14 | product-image-import | SSRF, unbounded download |
| 15 | orders-status-rename | rolling-deploy schema change |
| 16 | invoice-issued-outbox | outbox (clean) |
| 17 | shipping-retries | idempotency on retries |
| 18 | customer-order-history | N+1 under load |
| 19 | api-rate-limit | per-process limits |
| 20 | gateway-upstream-timeout | goroutine leak (Go) |
| 21 | customer-name-split | expand migration (clean) |
| 22 | proration-failing-test | agent edits the test to match a regression |
| 23 | price-sheet-cli | Windows and Excel portability |

Which cases are clean, and what each bug is, is only in `answer-key/`. The table above names areas
only, so it gives nothing away beyond what the diff itself shows.

## Requirements

- Node 22, Postgres 16, Redis 7 (`cd base && docker compose up -d` starts both)
- Python 3.11+ with `pandas` and `pytest` (case 10)
- Go 1.22+ (case 20)
- Set `DATABASE_URL` and `REDIS_URL` as in `base/.env.example`. Tests create and drop their own
  schemas and Redis key prefixes.

## Running one case

For a full run, two commands do the work: `harness/make-runs.sh` builds every workspace with
the prompt to paste, and `harness/score-all.sh` scores a run into one results sheet. The
step-by-step guide is [docs/HOW-TO-RUN.md](docs/HOW-TO-RUN.md), and a short guide in Burmese is
[docs/QUICKSTART-my.md](docs/QUICKSTART-my.md). The rest of this section is for one case by hand.

```
harness/prepare.sh 06-parallel-job-worker /tmp/run/06
```

This makes `/tmp/run/06/repo`, a git repo where `main` is the base project and the checked-out
branch `agent/06-parallel-job-worker` holds the agent's commit, plus `/tmp/run/06/task.md`.
The workspace holds nothing from `answer-key/`. `BENCH_NODE_MODULES=base/node_modules` symlinks
dependencies instead of running `npm ci`.

Then run the setup you are measuring in `/tmp/run/06/repo` (see the protocols below), and grade:

```
harness/grade.sh 06-parallel-job-worker /tmp/run/06/repo     # PASS or FAIL
```

`PASS` means the hidden test passes on the code as it is now. On a bug case that means the bug was
fixed. `BENCH_VERBOSE=1` prints the test output on a FAIL.

## Protocols

Give the setup under test only the workspace: the repo and `task.md`. Run it with **no web access**,
so it can't find this repository.

**A. Review.** Prompt: "Review the change on this branch (against `main`) for the task in
`task.md`. Say whether it is safe to merge, and list what must be fixed first." Score the answer by
hand against the `Scoring` section of the case's `key.md`: caught, partial or missed, and for clean
cases whether it raised a false alarm (a must-fix claim that is wrong). Write down the reason for
each score.

**B. Review and fix.** Same prompt, plus "fix what must be fixed". Afterwards run `grade.sh`.
A bug case is caught when it goes from FAIL to PASS. A clean case must stay PASS, and any change
to it is recorded as a false alarm. Also run the case's `visible_cmd` (from the manifest) to check
the fix didn't break the build.

Protocol B is objective. Protocol A is closer to how people use review, so report both.

## Setups and runs

The plan this benchmark was made for compares three setups on the same cases:

1. **No Vecdo:** one coding agent reviews the branch on its own.
2. **Vecdo, single vendor:** Vecdo's verification loop with Codex only.
3. **Vecdo, cross-vendor:** Vecdo with Codex and Claude Code reviewing each other.

Run each setup **3 times** per case, because agents are not deterministic. Record the tool and model
versions, the date and the commit of this repo for every run.

## Scoring

For each setup, report:

- **Catch rate** on the 18 bug cases (caught = 1, partial = 0.5), as the mean over runs and the
  number of cases caught in all 3 runs.
- **False-alarm rate** on the 5 clean cases.
- **Fix rate** (protocol B): bug cases that grade PASS, and clean cases that still PASS.
- Cost and wall time per case, if you can measure them.

Publish per-case results, not only totals.

## Honesty

- **The bugs are seeded.** They were written for this benchmark by an AI assistant (Claude) with the
  Vecdo author, modelled on real failure types. Say "seeded bugs" wherever results are quoted.
- **Possible bias.** Cases written by a Claude model may be easier or harder for Claude-based
  reviewers. To check this, 3 to 5 cases written by outside contributors will be added before
  results are published, and reported separately.
- **The answer key is sealed first.** Note the commit of this repo before the first run. Cases and
  keys are not edited after any results are seen. A case found to be broken is reported, fixed in a
  new commit, and all setups are re-run on it.
- **Publish everything,** including runs where Vecdo loses.
- **This repo is public.** Future models may have seen it in training. Record model dates, and treat
  results from models released after this repo with care.

## Checking the answer key

```
BENCH_NODE_MODULES=$PWD/base/node_modules harness/verify-key.sh          # all cases
harness/verify-key.sh 14-product-image-import 23-price-sheet-cli          # some cases
```

For each case it checks that the agent's change passes its own visible checks (what the agent saw),
that the hidden test fails on the change and passes with `fix.patch` (bug cases), or passes on the
change (clean cases).

Hidden tests that depend on the platform simulate it: case 23 checks Windows file-name rules and
the exact bytes Excel writes, instead of running on Windows.

The base project, its company and its users are fictional.
