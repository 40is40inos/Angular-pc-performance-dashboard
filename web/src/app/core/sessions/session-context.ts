import type { HistoryResponse, StoredSensor } from "@pc-dash/shared";
import { type KpiKey, resolveKpis } from "../telemetry/kpis";

/** Hardware shown next to a session: temps, clocks and power. */
const CONTEXT_KPIS: readonly KpiKey[] = [
  "cpuPackageTemp",
  "gpuTemp",
  "pCoreClock",
  "gpuClock",
  "cpuPackagePower",
  "gpuPower",
];

/** One sensor per context KPI, found by name like the Live tiles. */
export function contextSensorIds(sensors: readonly StoredSensor[]): string[] {
  return resolveKpis(sensors)
    .filter((k) => CONTEXT_KPIS.includes(k.key))
    .flatMap((k) => k.sensorIds.slice(0, 1));
}

/** `/api/history` request for a session window: 1 s buckets, ~600 points at most per series. */
export function contextRequest(
  ids: readonly string[],
  from: number,
  to: number,
) {
  const step = Math.max(1000, Math.ceil((to - from) / 600 / 1000) * 1000);
  return {
    url: "/api/history",
    params: { sensors: ids.join(","), from, to, step },
  };
}

export interface SeriesAverage {
  id: string;
  label: string;
  unit: string;
  avg: number | null;
}

/** Mean of each series over the window. Buckets are equal-width, so a plain mean is fair. */
export function seriesAverages(
  res: HistoryResponse | undefined,
): SeriesAverage[] {
  return (res?.series ?? []).map((s) => ({
    id: s.id,
    label: `${s.hardware} · ${s.name}`,
    unit: s.unit,
    avg: s.points.length
      ? s.points.reduce((sum, [, v]) => sum + v, 0) / s.points.length
      : null,
  }));
}
