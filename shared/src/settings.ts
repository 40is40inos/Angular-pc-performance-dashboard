/** Warn/critical levels for one KPI tile. */
export interface KpiThresholds {
  warn: number;
  crit: number;
}

/** `GET/PUT /api/settings`. Stored by the agent, edited on the Settings page. */
export interface Settings {
  /** KPI keys shown on the Live page, in order. `null` = all tiles in the default order. */
  pinnedTiles: string[] | null;
  /** Per KPI key; KPIs not listed use their built-in levels. */
  thresholds: Record<string, KpiThresholds>;
  /** LHM poll interval. */
  pollMs: number;
  /** Days of 1-minute history kept. */
  retentionDays: number;
  /** Monitor refresh rate, for the frame-time reference line. */
  refreshHz: number;
}

/** Limits shared by the agent's schema and the Settings form. */
export const SETTINGS_LIMITS = {
  pollMs: { min: 250, max: 10_000 },
  retentionDays: { min: 1, max: 90 },
  refreshHz: { min: 30, max: 540 },
} as const;

/** Defaults before anything is saved. The agent replaces poll and retention with its env config. */
export const DEFAULT_SETTINGS: Settings = {
  pinnedTiles: null,
  thresholds: {},
  pollMs: 1000,
  retentionDays: 7,
  refreshHz: 165,
};
