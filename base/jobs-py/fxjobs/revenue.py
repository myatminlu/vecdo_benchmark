"""Revenue rollups used by the monthly finance report."""
from __future__ import annotations

import pandas as pd


def revenue_by_currency(orders: pd.DataFrame) -> pd.DataFrame:
    """Total minor units per tenant and currency."""
    return (
        orders.groupby(["tenant_id", "currency"], as_index=False)["total_minor"]
        .sum()
        .sort_values(["tenant_id", "currency"], ignore_index=True)
    )
