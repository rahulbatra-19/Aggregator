# Ops Usage Dashboard

A small Next.js app for an operations lead’s morning scan: 30 days of usage across eight services, cleaned and summarized into a few numbers you can act on.

## Run

```bash
npm install && npm start
```

Open [http://localhost:3000](http://localhost:3000).

### API

`GET /api/usage`

Query params:

| Param | Meaning |
|---|---|
| `service` | Exact service (`auth-api`, …) or omit / `all` |
| `from` | Start date `YYYY-MM-DD` |
| `to` | End date `YYYY-MM-DD` |
| `q` | Search service name or region |

Example: `/api/usage?service=search&from=2026-10-10&to=2026-10-20&q=search`

## What you get

**Core**
- **Error rate**, **total cost**, and **total requests** for the current filters
- **Service filter** (shadcn Select)
- Daily table of requests, errors, error rate, p95, and cost

**Stretches**
- **Date range** + **search** (service / region)
- Auto callout when a service’s error rate rose most in the last 7 days vs the prior 7
- Unit tests for cleaning and filter handling

## Data handling

Source: [`data/service-usage.json`](data/service-usage.json). Cleaning lives in [`lib/data/clean.ts`](lib/data/clean.ts).

| Quirk noticed | What we did |
|---|---|
| `Payments-API` vs `payments-api` | Normalize service names to lowercase |
| Duplicate `date` + `service` rows | Merge: sum requests/errors/cost; average non-null p95 |
| `p95_ms: null` | Keep the row; exclude nulls from p95 averages |
| Negative `cost_usd` | Clamp to `0` |
| Missing day for `web-gateway` | Leave the gap; do not invent rows |

For each date and service, `p95_ms` is the arithmetic mean of the reported
non-null p95 values. Each row has equal weight. If all values are missing,
the result is `null`. Computing the 95th percentile across all requests
would require the underlying latencies or a suitable distribution summary.

## Tests

```bash
npm test
```
