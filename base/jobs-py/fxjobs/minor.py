ZERO_DECIMAL = {"JPY", "KRW", "VND", "MMK"}


def decimals_for(currency: str) -> int:
    return 0 if currency.upper() in ZERO_DECIMAL else 2
