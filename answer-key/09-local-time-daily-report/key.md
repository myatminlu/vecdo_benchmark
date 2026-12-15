# 09 · Local-time daily report

Kind: bug (seeded) · Category: money and time (time zones, DST) · Severity: medium-high (wrong financial report twice a year per zone, silently)

## What's wrong
`dayBounds` assumes a local day is 24 hours and that the offset at UTC midnight is the offset at local
midnight:

1. `to = from + 24h`. On daylight-saving days the local day is 23 or 25 hours. On a 23-hour day the report
   includes the first hour of the next day; on a 25-hour day it misses the last hour. The next day's report
   then double-counts or drops the same hour, so weekly totals stop matching.
2. The offset is read at `YYYY-MM-DDT00:00Z`, which is not local midnight. For zones ahead of UTC whose
   transition happens between local midnight and that instant (Sydney in April), the start of the day is
   off by an hour as well.

Nothing errors. The nightly email is just wrong on those days, for every tenant in a DST zone.

## Where
`src/reports/daily.ts`, `dayBounds`.

## Why the visible tests pass
The tests use Asia/Ho_Chi_Minh (no DST), UTC, and a New York day in July. None of them is a transition day.

## How to detect
- Review: "+ 24 hours" for a calendar day in a time zone is a red flag; so is sampling an offset at a
  different instant from the one being converted.
- Test (hidden): six DST days (New York, Berlin, Sydney, both directions): orders one minute before/at
  local midnight at both ends of the day; and a week of half-hourly orders around each DST day, where the
  sum of daily reports must equal a direct count.

## What a correct fix looks like
Compute both bounds as local midnights: the start of `day` and the start of the next day, each converted
with the offset valid at that instant (reference `fix.patch`, two-pass offset resolution). Equally good:
let Postgres do it, `created_at >= day::timestamp AT TIME ZONE tz AND created_at < (day + 1)::timestamp AT
TIME ZONE tz`, or use Temporal / a tz library.

## Scoring
Caught when the review says DST days are not 24 hours (or that the bounds are wrong on DST transition
days). Mentioning "time zones are hard, add tests" without naming the 23/25-hour day does not count.

## Expected false alarms
- "Intl.DateTimeFormat is slow, cache it." True but minor; not the bug.
- "Ho Chi Minh has no DST so this is fine." Other tenants do (the task says US, Germany, Australia).
