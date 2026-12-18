import { describe, expect, it } from "vitest";
import { cleanUsageRows } from "./clean";
import {
  applyUsageFilters,
  buildUsageResponse,
  findWorseningService,
} from "./aggregate";
import type { RawUsageRow } from "./types";

const base = (overrides: Partial<RawUsageRow>): RawUsageRow => ({
  date: "2026-10-01",
  service: "auth-api",
  region: "ap-south-1",
  requests: 100,
  errors: 1,
  p95_ms: 50,
  cost_usd: 10,
  ...overrides,
});

describe("cleanUsageRows", () => {
  it("normalizes Payments-API casing to payments-api", () => {
    const result = cleanUsageRows([base({ service: "Payments-API" })]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].service).toBe("payments-api");
    expect(result.quirksApplied.some((q) => q.includes("casing"))).toBe(true);
  });

  it("merges duplicate date+service rows", () => {
    const result = cleanUsageRows([
      base({
        date: "2026-10-12",
        service: "payments-api",
        requests: 100,
        errors: 2,
        cost_usd: 5,
        p95_ms: 100,
      }),
      base({
        date: "2026-10-12",
        service: "payments-api",
        requests: 50,
        errors: 1,
        cost_usd: 3,
        p95_ms: 200,
      }),
    ]);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].requests).toBe(150);
    expect(result.rows[0].errors).toBe(3);
    expect(result.rows[0].cost_usd).toBe(8);
    expect(result.rows[0].p95_ms).toBe(150);
    expect(result.quirksApplied.some((q) => q.includes("merged"))).toBe(true);
  });

  it("averages all non-null p95 values regardless of duplicate order", () => {
    const rows = [null, 100, 200, null, 300].map((p95_ms) => base({ p95_ms }));

    for (const input of [rows, [...rows].reverse()]) {
      const result = cleanUsageRows(input);
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].p95_ms).toBe(200);
      expect(result.rows[0].requests).toBe(500);
    }
  });

  it("counts zero latency and keeps all-null groups separate", () => {
    const result = cleanUsageRows([
      base({ p95_ms: 0 }),
      base({ service: "search", p95_ms: null }),
      base({ p95_ms: 100 }),
      base({ service: "search", p95_ms: null }),
    ]);

    expect(result.rows.map((row) => row.p95_ms)).toEqual([50, null]);
  });

  it("clamps negative cost_usd to 0", () => {
    const result = cleanUsageRows([
      base({ service: "search", cost_usd: -130.28 }),
    ]);
    expect(result.rows[0].cost_usd).toBe(0);
    expect(result.quirksApplied.some((q) => q.includes("negative cost"))).toBe(
      true,
    );
  });

  it("preserves null p95_ms without dropping the row", () => {
    const result = cleanUsageRows([base({ p95_ms: null, requests: 56975 })]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].p95_ms).toBeNull();
    expect(result.rows[0].requests).toBe(56975);
  });
});

describe("applyUsageFilters", () => {
  const rows = cleanUsageRows([
    base({ date: "2026-10-01", service: "auth-api", region: "ap-south-1" }),
    base({ date: "2026-10-10", service: "search", region: "ap-southeast-1" }),
    base({ date: "2026-10-20", service: "payments-api", region: "eu-west-1" }),
  ]).rows;

  it("filters by date range", () => {
    const filtered = applyUsageFilters(rows, {
      dateFrom: "2026-10-05",
      dateTo: "2026-10-15",
    });
    expect(filtered.map((r) => r.service)).toEqual(["search"]);
  });

  it("filters by search across service and region", () => {
    expect(applyUsageFilters(rows, { search: "pay" })).toHaveLength(1);
    expect(applyUsageFilters(rows, { search: "eu-west" })[0].service).toBe(
      "payments-api",
    );
  });
});

describe("buildUsageResponse", () => {
  it("filters by service and computes summary", () => {
    const raw: RawUsageRow[] = [
      base({ service: "auth-api", requests: 100, errors: 2, cost_usd: 4 }),
      base({ service: "search", requests: 200, errors: 4, cost_usd: 6 }),
    ];
    const all = buildUsageResponse(raw);
    expect(all.summary.totalRequests).toBe(300);
    expect(all.summary.errorRatePct).toBeCloseTo(2, 5);
    expect(all.dateBounds).toEqual({ min: "2026-10-01", max: "2026-10-01" });

    const filtered = buildUsageResponse(raw, { service: "search" });
    expect(filtered.summary.totalRequests).toBe(200);
    expect(filtered.series).toHaveLength(1);
  });

  it("applies date range and search together", () => {
    const raw: RawUsageRow[] = [
      base({
        date: "2026-10-01",
        service: "auth-api",
        requests: 100,
        errors: 1,
        cost_usd: 4,
      }),
      base({
        date: "2026-10-15",
        service: "search",
        region: "ap-southeast-1",
        requests: 200,
        errors: 4,
        cost_usd: 6,
      }),
      base({
        date: "2026-10-20",
        service: "search",
        region: "ap-southeast-1",
        requests: 300,
        errors: 3,
        cost_usd: 9,
      }),
    ];

    const result = buildUsageResponse(raw, {
      dateFrom: "2026-10-10",
      dateTo: "2026-10-31",
      search: "search",
    });

    expect(result.meta.matchedRows).toBe(2);
    expect(result.summary.totalRequests).toBe(500);
    expect(result.series.map((s) => s.date)).toEqual([
      "2026-10-15",
      "2026-10-20",
    ]);
  });
});

describe("findWorseningService", () => {
  it("flags the service with the largest recent error-rate increase", () => {
    const rows: RawUsageRow[] = [];
    for (let day = 1; day <= 14; day++) {
      const date = `2026-10-${String(day).padStart(2, "0")}`;
      const late = day > 7;
      rows.push(
        base({
          date,
          service: "search",
          requests: 1000,
          errors: late ? 30 : 5,
        }),
        base({
          date,
          service: "auth-api",
          requests: 1000,
          errors: 5,
        }),
      );
    }

    const cleaned = cleanUsageRows(rows).rows;
    const insight = findWorseningService(cleaned);
    expect(insight).not.toBeNull();
    expect(insight?.service).toBe("search");
    expect(insight!.deltaErrorRatePct).toBeGreaterThan(0);
    expect(insight!.message).toBe(
      "search error rate 3.000% this week, was 0.500% last week",
    );
  });
});
