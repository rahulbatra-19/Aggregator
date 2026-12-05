import { readFileSync } from "fs";
import path from "path";
import type { RawUsageRow } from "./types";

export function loadRawUsage(): RawUsageRow[] {
  const filePath = path.join(process.cwd(), "data", "service-usage.json");
  const raw = JSON.parse(readFileSync(filePath, "utf8")) as RawUsageRow[];
  return raw;
}
