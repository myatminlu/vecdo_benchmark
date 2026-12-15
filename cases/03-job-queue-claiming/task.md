The worker pops jobs from a Redis list (`RPOP`). If a worker pod is killed after the pop and before the
job finishes (deploys, OOM), the job is gone. We lost a batch of subscription changes last week this way.

Please add a Postgres-backed job queue that several worker replicas can pull from at the same time:
- jobs survive worker crashes and are picked up again by another worker
- failed jobs are retried later with backoff, up to a maximum number of attempts
- two workers must never run the same job at the same time
- it should reuse the existing job handlers

Don't remove the Redis queue yet; we'll migrate job types one at a time. Add tests.
