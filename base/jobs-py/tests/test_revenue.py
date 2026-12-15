import pandas as pd

from fxjobs.revenue import revenue_by_currency


def test_revenue_by_currency():
    orders = pd.DataFrame(
        {
            "order_id": [1, 2, 3],
            "tenant_id": ["acme", "acme", "beta"],
            "created_at": pd.to_datetime(["2026-03-01T10:00:00Z"] * 3, utc=True),
            "currency": ["EUR", "EUR", "JPY"],
            "total_minor": [1000, 250, 5000],
        }
    )
    out = revenue_by_currency(orders)
    assert out.to_dict("records") == [
        {"tenant_id": "acme", "currency": "EUR", "total_minor": 1250},
        {"tenant_id": "beta", "currency": "JPY", "total_minor": 5000},
    ]
