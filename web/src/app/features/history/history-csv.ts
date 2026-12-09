import type { HistoryResponse } from "@pc-dash/shared";

const cell = (text: string) =>
  /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;

/** One row per timestamp, one column per sensor; empty cells where a sensor has no bucket. */
export function historyToCsv(res: HistoryResponse): string {
  const header = [
    "time",
    ...res.series.map((s) => `${s.hardware} ${s.name} (${s.unit})`),
  ];
  const byTime = new Map<number, (number | undefined)[]>();
  res.series.forEach((s, col) => {
    for (const [t, v] of s.points) {
      const row =
        byTime.get(t) ??
        new Array<number | undefined>(res.series.length).fill(undefined);
      row[col] = v;
      byTime.set(t, row);
    }
  });
  const rows = [...byTime.entries()]
    .sort(([a], [b]) => a - b)
    .map(([t, values]) => [
      new Date(t).toISOString(),
      ...values.map((v) => (v === undefined ? "" : String(v))),
    ]);
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\n") + "\n";
}
