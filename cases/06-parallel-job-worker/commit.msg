Process worker batches concurrently

Run up to `concurrency` customers' jobs at a time (default: pool size), keeping
each customer's jobs in enqueue order. A failed job is still reported without
stopping the batch.
