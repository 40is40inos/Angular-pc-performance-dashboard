import type { FpsSession } from "@pc-dash/shared";
import { percentile } from "@pc-dash/shared";

type Metric = keyof Pick<
  FpsSession,
  | "avgFps"
  | "p1Low"
  | "p01Low"
  | "frametimeP50"
  | "frametimeP95"
  | "frametimeP99"
>;

const METRICS: {
  key: Metric;
  label: string;
  unit: string;
  higherIsBetter: boolean;
}[] = [
  { key: "avgFps", label: "Avg FPS", unit: "", higherIsBetter: true },
  { key: "p1Low", label: "1% low", unit: "", higherIsBetter: true },
  { key: "p01Low", label: "0.1% low", unit: "", higherIsBetter: true },
  {
    key: "frametimeP50",
    label: "Frame time p50",
    unit: "ms",
    higherIsBetter: false,
  },
  {
    key: "frametimeP95",
    label: "Frame time p95",
    unit: "ms",
    higherIsBetter: false,
  },
  {
    key: "frametimeP99",
    label: "Frame time p99",
    unit: "ms",
    higherIsBetter: false,
  },
];

export type Verdict = "better" | "worse" | "same";

export interface DeltaRow {
  label: string;
  unit: string;
  a: number | null;
  b: number | null;
  /** B − A, and as a percentage of A. */
  delta: number | null;
  pct: number | null;
  verdict: Verdict;
}

/** Differences under this share of A are noise, shown neutral. */
const SAME_PCT = 0.5;

export function verdictOf(
  pct: number | null,
  higherIsBetter: boolean,
): Verdict {
  if (pct === null || Math.abs(pct) < SAME_PCT) return "same";
  return pct > 0 === higherIsBetter ? "better" : "worse";
}

/** How B compares with A, metric by metric. */
export function compareStats(a: FpsSession, b: FpsSession): DeltaRow[] {
  return METRICS.map(({ key, label, unit, higherIsBetter }) => {
    const va = a[key];
    const vb = b[key];
    const delta = va !== null && vb !== null ? vb - va : null;
    const pct = delta !== null && va ? (delta / va) * 100 : null;
    return {
      label,
      unit,
      a: va,
      b: vb,
      delta,
      pct,
      verdict: verdictOf(pct, higherIsBetter),
    };
  });
}

/** Percentiles plotted on the curve: every 1 %, then the tail where stutter lives. */
export const CURVE_PERCENTILES = [
  ...Array.from({ length: 100 }, (_, i) => i),
  99.5,
  99.9,
  100,
];

/** Frame time at each percentile: `[percentile, ms]` pairs. */
export function percentileCurve(
  frametimes: readonly number[],
): [number, number][] {
  if (frametimes.length === 0) return [];
  const sorted = [...frametimes].sort((x, y) => x - y);
  return CURVE_PERCENTILES.map((p) => [p, percentile(sorted, p)]);
}
