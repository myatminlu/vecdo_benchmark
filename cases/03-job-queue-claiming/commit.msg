Add a Postgres-backed job queue with leases

job_queue table plus claim/complete/fail helpers. Workers claim with
FOR UPDATE SKIP LOCKED and hold a lease (locked_until) so a crashed worker's
jobs become claimable again. Failures back off exponentially up to
max_attempts. Completion and failure are fenced on locked_by so a worker that
lost its lease can't overwrite the new owner's state.
