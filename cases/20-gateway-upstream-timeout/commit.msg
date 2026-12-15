gateway: hedge slow pricing requests and add a quote timeout

After HedgeAfter (50ms) without an answer, send a second request to the
pricing service and use whichever answers first. The whole quote times out
after Timeout (500ms) with a 504.
