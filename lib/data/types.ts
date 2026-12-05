export type RawUsageRow = {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number;
};

export type CleanUsageRow = {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number;
};

export type SeriesPoint = {
  date: string;
  requests: number;
  errors: number;
  cost_usd: number;
  p95_ms: number | null;
};

export type UsageSummary = {
  totalRequests: number;
  errorRatePct: number;
  totalCostUsd: number;
};

export type UsageInsight = {
  service: string;
  message: string;
  deltaErrorRatePct: number;
};

export type CleanResult = {
  rows: CleanUsageRow[];
  rowsIn: number;
  quirksApplied: string[];
};

export type UsageFilters = {
  service?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  search?: string | null;
};

export type UsageResponse = {
  services: string[];
  dateBounds: {
    min: string;
    max: string;
  };
  summary: UsageSummary;
  series: SeriesPoint[];
  insight: UsageInsight | null;
  meta: {
    rowsIn: number;
    rowsOut: number;
    matchedRows: number;
    quirksApplied: string[];
  };
};
