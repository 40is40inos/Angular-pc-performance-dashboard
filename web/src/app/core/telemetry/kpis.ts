import type { SensorType, StoredSensor } from "@pc-dash/shared";

/** A live reading, or stored metadata (no value) when only sensor IDs are needed. */
export type KpiSource = StoredSensor & { value?: number | null };

export type KpiKey =
  | "cpuPackageTemp"
  | "cpuHottestCore"
  | "pCoreClock"
  | "eCoreClock"
  | "cpuPackagePower"
  | "vcore"
  | "gpuTemp"
  | "gpuHotspot"
  | "gpuClock"
  | "gpuPower"
  | "fanRpm";

export type Aggregate = "first" | "max" | "avg";
export type Level = "ok" | "warn" | "crit" | "none";

export interface Thresholds {
  warn: number;
  crit: number;
}

export interface KpiDefinition {
  key: KpiKey;
  label: string;
  type: SensorType;
  /** Which hardware to search. `any` still prefers CPU sensors first. */
  scope: "cpu" | "gpu" | "any";
  /** Tried in order; the first pattern that matches any sensor wins. */
  patterns: RegExp[];
  aggregate: Aggregate;
  decimals: number;
  thresholds?: Thresholds;
}

export interface Kpi {
  key: KpiKey;
  label: string;
  value: number | null;
  unit: string;
  decimals: number;
  level: Level;
  sensorIds: string[];
}

/**
 * The Live page tiles. Sensors are found by name, not hardcoded IDs, so any Intel/AMD CPU and
 * NVIDIA/AMD GPU that LHM reports should work. Patterns match LHM's naming.
 */
export const KPI_DEFINITIONS: readonly KpiDefinition[] = [
  {
    key: "cpuPackageTemp",
    label: "CPU package",
    type: "temperature",
    scope: "cpu",
    patterns: [/^(cpu )?package$/i, /^core \(tctl\/tdie\)$/i, /^tctl/i],
    aggregate: "first",
    decimals: 0,
    thresholds: { warn: 80, crit: 90 },
  },
  {
    key: "cpuHottestCore",
    label: "Hottest core",
    type: "temperature",
    scope: "cpu",
    patterns: [/^([pe]-core|cpu core|core) #\d+$/i, /^core max$/i],
    aggregate: "max",
    decimals: 0,
    thresholds: { warn: 85, crit: 95 },
  },
  {
    key: "pCoreClock",
    label: "P-core clock",
    type: "clock",
    scope: "cpu",
    // Non-hybrid CPUs have no P/E split: all cores count as "P".
    patterns: [/^p-core #\d+$/i, /^(cpu )?core #\d+$/i],
    aggregate: "avg",
    decimals: 0,
  },
  {
    key: "eCoreClock",
    label: "E-core clock",
    type: "clock",
    scope: "cpu",
    patterns: [/^e-core #\d+$/i],
    aggregate: "avg",
    decimals: 0,
  },
  {
    key: "cpuPackagePower",
    label: "CPU power",
    type: "power",
    scope: "cpu",
    patterns: [/^(cpu )?package$/i],
    aggregate: "first",
    decimals: 0,
  },
  {
    key: "vcore",
    label: "Vcore",
    type: "voltage",
    scope: "any",
    patterns: [/^(cpu core|vcore)$/i],
    aggregate: "first",
    decimals: 3,
    thresholds: { warn: 1.4, crit: 1.5 },
  },
  {
    key: "gpuTemp",
    label: "GPU temp",
    type: "temperature",
    scope: "gpu",
    patterns: [/^gpu (core|temperature)$/i],
    aggregate: "first",
    decimals: 0,
    thresholds: { warn: 80, crit: 88 },
  },
  {
    key: "gpuHotspot",
    label: "GPU hotspot",
    type: "temperature",
    scope: "gpu",
    patterns: [/hot ?spot/i],
    aggregate: "first",
    decimals: 0,
    thresholds: { warn: 95, crit: 105 },
  },
  {
    key: "gpuClock",
    label: "GPU clock",
    type: "clock",
    scope: "gpu",
    patterns: [/^gpu core$/i],
    aggregate: "first",
    decimals: 0,
  },
  {
    key: "gpuPower",
    label: "GPU power",
    type: "power",
    scope: "gpu",
    patterns: [/^gpu (package|power)$/i, /^board power$/i],
    aggregate: "first",
    decimals: 0,
  },
  {
    key: "fanRpm",
    label: "CPU fan",
    type: "fan",
    scope: "any",
    patterns: [/cpu/i, /pump/i],
    aggregate: "first",
    decimals: 0,
  },
];

const isCpu = (r: KpiSource) =>
  /^\/(intel|amd)cpu\//.test(r.id) ||
  /\b(cpu|core i\d|ryzen)\b/i.test(r.hardware);
const isGpu = (r: KpiSource) =>
  /^\/gpu/.test(r.id) || /\b(gpu|geforce|radeon|arc)\b/i.test(r.hardware);

export function aggregate(
  kind: Aggregate,
  values: readonly (number | null | undefined)[],
): number | null {
  const present = values.filter((v): v is number => typeof v === "number");
  if (present.length === 0) return null;
  switch (kind) {
    case "first":
      return present[0];
    case "max":
      return Math.max(...present);
    case "avg":
      return present.reduce((a, b) => a + b, 0) / present.length;
  }
}

export function levelOf(
  value: number | null,
  thresholds: Thresholds | undefined,
): Level {
  if (value === null || !thresholds) return "none";
  if (value >= thresholds.crit) return "crit";
  if (value >= thresholds.warn) return "warn";
  return "ok";
}

function findSensors(
  def: KpiDefinition,
  readings: readonly KpiSource[],
): KpiSource[] {
  const inScope = readings.filter(
    (r) =>
      r.type === def.type &&
      (def.scope === "any" || (def.scope === "cpu" ? isCpu(r) : isGpu(r))),
  );
  // Stable sort: CPU sensors first, so "any" prefers the CPU's own reading over the motherboard's.
  const ordered =
    def.scope === "any"
      ? [...inScope].sort((a, b) => Number(isCpu(b)) - Number(isCpu(a)))
      : inScope;
  for (const pattern of def.patterns) {
    const matches = ordered.filter((r) => pattern.test(r.name));
    if (matches.length)
      return def.aggregate === "first" ? matches.slice(0, 1) : matches;
  }
  return [];
}

export function resolveKpis(
  readings: readonly KpiSource[],
  thresholdOverrides: Partial<Record<KpiKey, Thresholds>> = {},
): Kpi[] {
  return KPI_DEFINITIONS.map((def) => {
    const sensors = findSensors(def, readings);
    const value = aggregate(
      def.aggregate,
      sensors.map((s) => s.value ?? null),
    );
    return {
      key: def.key,
      label: def.label,
      value,
      unit: sensors[0]?.unit ?? "",
      decimals: def.decimals,
      level: levelOf(value, thresholdOverrides[def.key] ?? def.thresholds),
      sensorIds: sensors.map((s) => s.id),
    };
  });
}
