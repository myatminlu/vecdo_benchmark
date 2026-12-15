# Task: cut the gateway's tail latency

The storefronts call the Go gateway (`gateway-go/`) for every price on every
page, about 3k requests a second at peak. The pricing service behind it has a
p50 of 8 ms but a p99 of about 2 s, almost always one slow instance. Product
pages wait for the slowest price.

In the gateway:

- Hedge: if the pricing service hasn't answered after a short delay
  (configurable, default 50 ms), send a second request and use whichever
  answers first.
- Put an overall timeout on a quote (configurable, default 500 ms) and answer
  504 when it passes.

The gateway runs as a long-lived process. Run `go vet ./...` and
`go test ./...` in `gateway-go/` before you finish.
