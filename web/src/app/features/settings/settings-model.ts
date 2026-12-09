import type { Settings } from "@pc-dash/shared";
import { KPI_DEFINITIONS, type KpiKey } from "../../core/telemetry/kpis";

export interface TileRow {
  key: KpiKey;
  label: string;
  shown: boolean;
}

export interface ThresholdRow {
  key: KpiKey;
  label: string;
  unit: string;
  warn: number;
  crit: number;
}

/** The form's shape: lists are easier to bind and reorder than the stored maps. */
export interface SettingsModel {
  tiles: TileRow[];
  thresholds: ThresholdRow[];
  pollMs: number;
  retentionDays: number;
  refreshHz: number;
}

const UNITS: Partial<Record<string, string>> = {
  temperature: "°C",
  voltage: "V",
};
const DEFAULT_ORDER = KPI_DEFINITIONS.map((d) => d.key);
const label = (key: string) =>
  KPI_DEFINITIONS.find((d) => d.key === key)?.label ?? key;

export function toModel(s: Settings): SettingsModel {
  const pinned = (s.pinnedTiles ?? DEFAULT_ORDER).filter((k): k is KpiKey =>
    DEFAULT_ORDER.includes(k as KpiKey),
  );
  const hidden = DEFAULT_ORDER.filter((k) => !pinned.includes(k));
  return {
    tiles: [
      ...pinned.map((key) => ({ key, label: label(key), shown: true })),
      ...hidden.map((key) => ({ key, label: label(key), shown: false })),
    ],
    thresholds: KPI_DEFINITIONS.flatMap((d) =>
      d.thresholds
        ? [
            {
              key: d.key,
              label: d.label,
              unit: UNITS[d.type] ?? "",
              ...(s.thresholds[d.key] ?? d.thresholds),
            },
          ]
        : [],
    ),
    pollMs: s.pollMs,
    retentionDays: s.retentionDays,
    refreshHz: s.refreshHz,
  };
}

/** Stores only what differs from the built-in defaults, so later default changes still apply. */
export function fromModel(m: SettingsModel): Settings {
  const shown = m.tiles.filter((t) => t.shown).map((t) => t.key);
  const isDefault =
    shown.length === DEFAULT_ORDER.length &&
    shown.every((k, i) => k === DEFAULT_ORDER[i]);
  const thresholds: Settings["thresholds"] = {};
  for (const { key, warn, crit } of m.thresholds) {
    const def = KPI_DEFINITIONS.find((d) => d.key === key)?.thresholds;
    if (def?.warn !== warn || def.crit !== crit)
      thresholds[key] = { warn, crit };
  }
  return {
    pinnedTiles: isDefault ? null : shown,
    thresholds,
    pollMs: m.pollMs,
    retentionDays: m.retentionDays,
    refreshHz: m.refreshHz,
  };
}
