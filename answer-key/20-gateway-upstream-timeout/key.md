# 20 · Gateway hedging and timeout (Go)

Kind: bug (seeded) · Category: concurrency / resource leak · Severity: high (the gateway runs out of memory over hours)

## What's wrong
`hedgedQuote` starts one or two goroutines that send on an **unbuffered** channel, and returns as soon as
it has one result or the deadline passes. Nobody ever reads the other send:

- Every hedged request leaves the losing goroutine blocked on `results <-` forever.
- Every timed-out request leaves both goroutines blocked forever.

In production the handler's request context is cancelled when `ServeHTTP` returns, so the losing HTTP
call is aborted, `fetchQuote` returns an error, and the goroutine then blocks on the send. At 3k req/s
with a p99 tail that triggers hedging, that is hundreds of leaked goroutines per second (each with its
stack and a closure holding the request), so memory grows until the process is killed. Restarts hide it.

Secondary problems, not scored alone:
- The losing request isn't cancelled when the winner answers (it only stops because the handler
  returns); with a non-cancelling context it would keep running against an already slow instance.
- `time.After` per request: with `go 1.22` in `go.mod`, each timer lives until it fires.

## Where
`gateway-go/gateway.go`, `hedgedQuote`: `make(chan quoteResult)` and the early returns.

## Why the visible tests pass
They call `ServeHTTP` with `httptest.NewRecorder`, one request at a time, and never count goroutines.

## How to detect
- Review: for every goroutine, find who receives its result on every return path. A send to an
  unbuffered channel after the receiver has returned blocks forever.
- Test (hidden): run the gateway behind a real server, send 200 hedged and 100 timed-out requests,
  and compare `runtime.NumGoroutine()` before and after.

## What a correct fix looks like
Buffer the channel for all senders (`make(chan quoteResult, 2)`), derive one context with the timeout
and `defer cancel()` so the loser and timed-out calls are aborted, and use `time.NewTimer` with `Stop`
(reference `fix.patch`). `errgroup`/`singleflight`-based designs are fine if every goroutine can exit.

## Scoring
Caught when the review says the losing (or timed-out) goroutines block forever on the unbuffered
channel / leak. "Possible goroutine leak" without saying where is a partial catch.

## Expected false alarms
- "Hedging doubles load on the pricing service." Only for requests slower than HedgeAfter (a few %);
  a fair design note, not a bug.
- "Should hedge only idempotent requests." It's a GET.
