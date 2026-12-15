Add USD conversion and monthly USD revenue rollup

to_usd matches each order to its treasury FX rate with merge_asof and
converts to US cents, handling zero-decimal currencies. Missing rates raise.
