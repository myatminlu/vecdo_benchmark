# Task: make the job worker process jobs concurrently

After last week's pricing change we enqueued ~180k `subscription.*` jobs and the
worker fleet took over 9 hours to drain them. Support had customers asking why
their plan change hadn't shown up yet.

`processBatch` in `src/jobs/worker.ts` handles one job at a time. Each job takes
~15 ms, almost all of it waiting on Postgres, so the worker process is idle most
of the time.

Make `processBatch` run jobs concurrently so a single worker process gets
through a batch much faster.

- Keep the `BatchResult` reporting as it is (a failed job is reported and does
  not stop the batch).
- Don't break existing behaviour; the existing worker tests must keep passing.
- Make the concurrency configurable, with a sensible default so we don't have to
  touch the deploy config.
- Add tests.

Run `npm run check` before you finish.
