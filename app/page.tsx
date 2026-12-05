"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { UsageResponse } from "@/lib/data/types";
import { DateCalendar } from "@/components/date-calendar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function formatNumber(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

function formatPct(n: number): string {
  return `${n.toFixed(3)}%`;
}

function formatUsd(n: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(n);
}

export default function HomePage() {
  const [service, setService] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<UsageResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const datesReady = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (service !== "all") params.set("service", service);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    if (search) params.set("q", search);

    const qs = params.toString();

    fetch(`/api/usage${qs ? `?${qs}` : ""}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`API ${res.status}`);
        return res.json() as Promise<UsageResponse>;
      })
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        if (!datesReady.current && payload.dateBounds.min && payload.dateBounds.max) {
          datesReady.current = true;
          setDateFrom(payload.dateBounds.min);
          setDateTo(payload.dateBounds.max);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load usage");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [service, dateFrom, dateTo, search]);

  const serviceLabel = service === "all" ? "All services" : service;

  const rangeLabel = useMemo(() => {
    if (!dateFrom && !dateTo) return "full window";
    if (dateFrom && dateTo) return `${dateFrom} → ${dateTo}`;
    if (dateFrom) return `from ${dateFrom}`;
    return `until ${dateTo}`;
  }, [dateFrom, dateTo]);

  return (
    <main>
      <header className="header">
        <div className="brand">
          <p className="eyebrow">Morning ops scan</p>
          <h1>Service usage</h1>
          <p className="lede">
            Thirty days across eight services. Check error rate and spend first,
            then drill into the day table if something looks off.
          </p>
        </div>
      </header>

      <section className="filters" aria-label="Filters">
        <div className="filter-card">
          <div className="filter-label">
            Service
            <Select
              value={service}
              onValueChange={(value) => {
                if (value != null) setService(value);
              }}
            >
              <SelectTrigger aria-label="Filter by service" className="w-full">
                <SelectValue>
                  {(value) =>
                    !value || value === "all" ? "All services" : String(value)
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All services</SelectItem>
                {(data?.services ?? []).map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="filter-card">
          <div className="filter-label">
            From
            <DateCalendar
              label="Start date"
              value={dateFrom}
              min={data?.dateBounds.min}
              max={dateTo || data?.dateBounds.max}
              onChange={setDateFrom}
            />
          </div>
        </div>

        <div className="filter-card">
          <div className="filter-label">
            To
            <DateCalendar
              label="End date"
              value={dateTo}
              min={dateFrom || data?.dateBounds.min}
              max={data?.dateBounds.max}
              onChange={setDateTo}
            />
          </div>
        </div>

        <div className="filter-card filter-card-wide">
          <div className="filter-label">
            Search
            <input
              type="search"
              className="filter-input"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Service or region…"
              aria-label="Search services or regions"
            />
          </div>
        </div>
      </section>

      {loading && <p className="loading">Loading usage…</p>}
      {error && <p className="error">Could not load data: {error}</p>}

      {data && !loading && (
        <>
          <section className="kpis" aria-label="Key metrics">
            <div className="kpi">
              <span>Error rate</span>
              <strong>{formatPct(data.summary.errorRatePct)}</strong>
              <p>Reliability for {serviceLabel}</p>
            </div>
            <div className="kpi">
              <span>Total cost</span>
              <strong>{formatUsd(data.summary.totalCostUsd)}</strong>
              <p>Spend over the window</p>
            </div>
            <div className="kpi">
              <span>Total requests</span>
              <strong>{formatNumber(data.summary.totalRequests)}</strong>
              <p>Traffic volume</p>
            </div>
          </section>

          {data.insight && (
            <div className="insight" role="status">
              <span className="insight-mark" aria-hidden="true">
                !
              </span>
              <div>{data.insight.message}</div>
            </div>
          )}

          <section className="panel">
            <div className="panel-head">
              <h2>Daily usage</h2>
              <span>
                {data.series.length} days · {serviceLabel} · {rangeLabel}
                {search ? ` · “${search}”` : ""}
              </span>
            </div>
            <div className="table-wrap">
              {data.series.length === 0 ? (
                <p className="empty">No rows match these filters.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Requests</th>
                      <th>Errors</th>
                      <th>Error rate</th>
                      <th>p95 (ms)</th>
                      <th>Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.series.map((row) => {
                      const rate =
                        row.requests > 0
                          ? (row.errors / row.requests) * 100
                          : 0;
                      return (
                        <tr key={row.date}>
                          <td>{row.date}</td>
                          <td className="mono">{formatNumber(row.requests)}</td>
                          <td className="mono">{formatNumber(row.errors)}</td>
                          <td className="mono">{formatPct(rate)}</td>
                          <td className="mono">
                            {row.p95_ms == null ? (
                              <span className="muted">—</span>
                            ) : (
                              formatNumber(row.p95_ms)
                            )}
                          </td>
                          <td className="mono">{formatUsd(row.cost_usd)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
