import type {
  CleanUsageRow,
  SeriesPoint,
  UsageFilters,
  UsageInsight,
  UsageResponse,
  RawUsageRow,
} from "./types";
import { cleanUsageRows } from "./clean";

function addUp(rows: CleanUsageRow[]) {
  let requests = 0;
  let errors = 0;
  let cost = 0;

  for (const row of rows) {
    requests += row.requests;
    errors += row.errors;
    cost += row.cost_usd;
  }

  return { requests, errors, cost };
}

function errorRate(requests: number, errors: number) {
  if (requests <= 0) return 0;
  return (errors / requests) * 100;
}

export function applyUsageFilters(
  rows: CleanUsageRow[],
  filters: UsageFilters = {},
) {
  const service =
    filters.service && filters.service !== "all"
      ? filters.service.trim().toLowerCase()
      : "";
  const from = filters.dateFrom?.trim() || "";
  const to = filters.dateTo?.trim() || "";
  const search = filters.search?.trim().toLowerCase() || "";

  return rows.filter((row) => {
    if (service && row.service !== service) return false;
    if (from && row.date < from) return false;
    if (to && row.date > to) return false;
    if (
      search &&
      !`${row.service} ${row.region}`.toLowerCase().includes(search)
    ) {
      return false;
    }
    return true;
  });
}

function dailySeries(rows: CleanUsageRow[]): SeriesPoint[] {
  const byDate = new Map<string, CleanUsageRow[]>();

  for (const row of rows) {
    const day = byDate.get(row.date) ?? [];
    day.push(row);
    byDate.set(row.date, day);
  }

  return [...byDate.keys()].sort().map((date) => {
    const day = byDate.get(date) ?? [];
    const totals = addUp(day);
    const p95s = day.map((row) => row.p95_ms).filter((n) => n != null);

    return {
      date,
      requests: totals.requests,
      errors: totals.errors,
      cost_usd: Math.round(totals.cost * 100) / 100,
      p95_ms:
        p95s.length === 0
          ? null
          : Math.round(
              (p95s.reduce((sum, n) => sum + n, 0) / p95s.length) * 10,
            ) / 10,
    };
  });
}

// Last 7 days vs the 7 before that. Call out the service whose error rate rose the most.
export function findWorseningService(rows: CleanUsageRow[]): UsageInsight | null {
  const dates = [...new Set(rows.map((row) => row.date))].sort();
  if (dates.length < 14) return null;

  const thisWeek = new Set(dates.slice(-7));
  const lastWeek = new Set(dates.slice(-14, -7));
  let worst: UsageInsight | null = null;

  for (const service of new Set(rows.map((row) => row.service))) {
    const mine = rows.filter((row) => row.service === service);
    const recent = mine.filter((row) => thisWeek.has(row.date));
    const prior = mine.filter((row) => lastWeek.has(row.date));
    if (recent.length === 0 || prior.length === 0) continue;

    const recentTotals = addUp(recent);
    const priorTotals = addUp(prior);
    const recentRate = errorRate(recentTotals.requests, recentTotals.errors);
    const priorRate = errorRate(priorTotals.requests, priorTotals.errors);
    const change = recentRate - priorRate;

    // Ignore noise smaller than 0.05 percentage points.
    if (change <= 0.05) continue;
    if (worst && change <= worst.deltaErrorRatePct) continue;

    worst = {
      service,
      deltaErrorRatePct: Math.round(change * 1000) / 1000,
      message: `${service} error rate ${recentRate.toFixed(3)}% this week, was ${priorRate.toFixed(3)}% last week`,
    };
  }

  return worst;
}

export function buildUsageResponse(
  raw: RawUsageRow[],
  filters: UsageFilters = {},
): UsageResponse {
  const cleaned = cleanUsageRows(raw);
  const dates = [...new Set(cleaned.rows.map((row) => row.date))].sort();
  const visible = applyUsageFilters(cleaned.rows, filters);
  const totals = addUp(visible);

  // The banner should still name the worst service even when one service is selected.
  const forInsight = applyUsageFilters(cleaned.rows, {
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    search: filters.search,
  });

  return {
    services: [...new Set(cleaned.rows.map((row) => row.service))].sort(),
    dateBounds: {
      min: dates[0] ?? "",
      max: dates[dates.length - 1] ?? "",
    },
    summary: {
      totalRequests: totals.requests,
      errorRatePct: errorRate(totals.requests, totals.errors),
      totalCostUsd: Math.round(totals.cost * 100) / 100,
    },
    series: dailySeries(visible),
    insight: findWorseningService(forInsight),
    meta: {
      rowsIn: cleaned.rowsIn,
      rowsOut: cleaned.rows.length,
      matchedRows: visible.length,
      quirksApplied: cleaned.quirksApplied,
    },
  };
}
