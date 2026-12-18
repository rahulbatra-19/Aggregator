import type { CleanResult, CleanUsageRow, RawUsageRow } from "./types";

// Fix the rough rows, then collapse duplicate date+service into one.
export function cleanUsageRows(raw: RawUsageRow[]): CleanResult {
  const notes = new Set<string>();
  const fixed: CleanUsageRow[] = [];

  for (const row of raw) {
    const service = row.service.trim().toLowerCase();
    if (service !== row.service) {
      notes.add(`normalized service casing: "${row.service}" → "${service}"`);
    }

    let cost = row.cost_usd;
    if (cost < 0) {
      notes.add(`clamped negative cost_usd on ${row.date}/${service}: ${cost} → 0`);
      cost = 0;
    }

    if (row.p95_ms == null) {
      notes.add("kept rows with null p95_ms (excluded from p95 averages)");
    }

    fixed.push({
      date: row.date,
      service,
      region: row.region,
      requests: row.requests,
      errors: row.errors,
      p95_ms: row.p95_ms,
      cost_usd: cost,
    });
  }

  const merged = new Map<
    string,
    { row: CleanUsageRow; p95Sum: number; p95Count: number }
  >();

  for (const row of fixed) {
    const key = `${row.date}|${row.service}`;
    let group = merged.get(key);

    if (!group) {
      group = { row, p95Sum: 0, p95Count: 0 };
      merged.set(key, group);
    } else {
      notes.add(`merged duplicate rows for ${row.date}/${row.service}`);
      group.row.requests += row.requests;
      group.row.errors += row.errors;
      group.row.cost_usd += row.cost_usd;
    }

    if (row.p95_ms != null) {
      group.p95Sum += row.p95_ms;
      group.p95Count++;
    }
  }

  const rows = Array.from(merged.values(), ({ row, p95Sum, p95Count }) => {
    row.p95_ms = p95Count === 0 ? null : p95Sum / p95Count;
    return row;
  });

  rows.sort((a, b) => {
    if (a.date === b.date) return a.service.localeCompare(b.service);
    return a.date.localeCompare(b.date);
  });

  return {
    rows,
    rowsIn: raw.length,
    quirksApplied: [...notes],
  };
}
