"""Loading helpers. Exports from the warehouse are CSV with ISO-8601 UTC timestamps."""
from __future__ import annotations

import pandas as pd

ORDER_COLUMNS = ["order_id", "tenant_id", "created_at", "currency", "total_minor"]
RATE_COLUMNS = ["currency", "effective_at", "usd_per_unit"]


def load_orders(path: str) -> pd.DataFrame:
    df = pd.read_csv(path, dtype={"order_id": "int64", "tenant_id": "string", "currency": "string", "total_minor": "int64"})
    df["created_at"] = pd.to_datetime(df["created_at"], utc=True)
    return df[ORDER_COLUMNS]


def load_rates(path: str) -> pd.DataFrame:
    """FX rates from the treasury feed. A rate applies from `effective_at` until the next rate for that currency."""
    df = pd.read_csv(path, dtype={"currency": "string", "usd_per_unit": "float64"})
    df["effective_at"] = pd.to_datetime(df["effective_at"], utc=True)
    return df[RATE_COLUMNS]
