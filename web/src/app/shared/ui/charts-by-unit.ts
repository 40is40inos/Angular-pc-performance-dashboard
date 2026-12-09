import type { HistoryResponse } from "@pc-dash/shared";
import type { ChartSeries } from "./time-series-chart";

const TITLES: Record<string, string> = {
  "°C": "Temperatures",
  MHz: "Clocks",
  W: "Power",
  V: "Voltages",
  RPM: "Fans",
  "%": "Load",
};

export interface UnitChart {
  unit: string;
  title: string;
  series: ChartSeries[];
}

/** One chart per unit, so °C and MHz never share an axis. */
export function chartsByUnit(res: HistoryResponse | undefined): UnitChart[] {
  const byUnit = new Map<string, ChartSeries[]>();
  for (const s of res?.series ?? []) {
    byUnit.set(s.unit, [
      ...(byUnit.get(s.unit) ?? []),
      { name: `${s.hardware} · ${s.name}`, data: s.points },
    ]);
  }
  return [...byUnit].map(([unit, series]) => ({
    unit,
    title: TITLES[unit] ?? "Sensors",
    series,
  }));
}
