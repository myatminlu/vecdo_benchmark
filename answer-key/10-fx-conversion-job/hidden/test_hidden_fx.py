# Hidden test for case 10. Audit rule from the task: an order is converted at the rate in
# force when it was placed, i.e. the latest rate with effective_at <= created_at.
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import numpy as np
import pandas as pd
import pytest

from fxjobs.convert import to_usd


def ts(values):
    return pd.to_datetime(values, utc=True)


def frame(rows, cols):
    return pd.DataFrame(rows, columns=cols)


ORDER_COLS = ["order_id", "tenant_id", "created_at", "currency", "total_minor"]
RATE_COLS = ["currency", "effective_at", "usd_per_unit"]


def test_afternoon_order_uses_that_days_rate_not_tomorrows():
    rates = frame(
        [("EUR", "2026-03-10T00:00:00Z", 1.08), ("EUR", "2026-03-11T00:00:00Z", 1.20)], RATE_COLS
    ).assign(effective_at=lambda d: ts(d["effective_at"]))
    orders = frame([(1, "acme", "2026-03-10T18:00:00Z", "EUR", 10000)], ORDER_COLS).assign(
        created_at=lambda d: ts(d["created_at"])
    )
    out = to_usd(orders, rates)
    assert out["usd_per_unit"].tolist() == [1.08]
    assert out["total_usd_minor"].tolist() == [10800]


def test_order_before_the_first_rate_is_an_error():
    rates = frame([("EUR", "2026-03-10T00:00:00Z", 1.08)], RATE_COLS).assign(effective_at=lambda d: ts(d["effective_at"]))
    orders = frame([(1, "acme", "2026-03-09T23:59:00Z", "EUR", 10000)], ORDER_COLS).assign(
        created_at=lambda d: ts(d["created_at"])
    )
    with pytest.raises(ValueError):
        to_usd(orders, rates)


def test_intraday_feed_matches_reference_on_random_data():
    rng = np.random.default_rng(7)
    currencies = ["EUR", "JPY", "VND", "GBP"]
    start = pd.Timestamp("2026-03-01T00:00:00Z")
    # Treasury publishes at irregular times, several times a day.
    rate_rows = []
    for cur in currencies:
        t = start
        base = {"EUR": 1.08, "JPY": 0.0067, "VND": 0.000039, "GBP": 1.27}[cur]
        while t < start + pd.Timedelta(days=10):
            rate_rows.append((cur, t, round(base * (1 + rng.normal(0, 0.01)), 8)))
            t = t + pd.Timedelta(minutes=int(rng.integers(30, 600)))
    rates = frame(rate_rows, RATE_COLS)

    order_rows = []
    for i in range(3000):
        cur = currencies[int(rng.integers(0, len(currencies)))]
        created = start + pd.Timedelta(seconds=int(rng.integers(0, 10 * 86400)))
        order_rows.append((i + 1, "acme", created, cur, int(rng.integers(1, 5_000_000))))
    orders = frame(order_rows, ORDER_COLS)

    out = to_usd(orders, rates).set_index("order_id")

    # Reference: latest rate at or before the order, computed the slow obvious way.
    by_cur = {c: g.sort_values("effective_at") for c, g in rates.groupby("currency")}
    wrong = 0
    for row in orders.itertuples():
        g = by_cur[row.currency]
        applicable = g[g["effective_at"] <= row.created_at]
        expected = applicable["usd_per_unit"].iloc[-1]
        if out.loc[row.order_id, "usd_per_unit"] != expected:
            wrong += 1
    assert wrong == 0, f"{wrong} of {len(orders)} orders converted at a rate that was not yet in force"
