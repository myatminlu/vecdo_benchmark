# Task: daily sales report in the tenant's time zone

`dailySales` (used by the nightly report email and `shopcore report`) cuts days
at UTC midnight. Our tenants are in Vietnam, the US, Germany and Australia, and
shop owners keep asking why "yesterday's sales" in the email don't match their
till. A tenant in Ho Chi Minh City sees every order after 7 am counted on the
wrong day boundary.

Every tenant already has an IANA time zone in `tenants.timezone`.

Change `dailySales` so a day is a calendar day in the tenant's time zone:
midnight to midnight local time. Include the time zone in the result so the
email can show it. Don't add dependencies for this; Node's `Intl` is enough.

Run `npm run check` before you finish.
