import { NextRequest, NextResponse } from "next/server";
import { buildUsageResponse } from "@/lib/data/aggregate";
import { loadRawUsage } from "@/lib/data/load";

export function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const raw = loadRawUsage();
  const payload = buildUsageResponse(raw, {
    service: searchParams.get("service"),
    dateFrom: searchParams.get("from"),
    dateTo: searchParams.get("to"),
    search: searchParams.get("q"),
  });
  return NextResponse.json(payload);
}
