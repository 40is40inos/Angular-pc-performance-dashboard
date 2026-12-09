import type { Settings } from "@pc-dash/shared";
import type { DatabaseSync } from "node:sqlite";

const KEY = "settings";

/** Settings as one JSON row. Stored values win over the defaults (which come from env config). */
export class SettingsStore {
  constructor(
    private readonly db: DatabaseSync,
    private readonly defaults: Settings,
  ) {}

  get(): Settings {
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key = ?")
      .get(KEY);
    if (!row) return { ...this.defaults };
    // A corrupt row falls back to defaults instead of breaking the agent.
    try {
      return {
        ...this.defaults,
        ...(JSON.parse(String(row["value"])) as Partial<Settings>),
      };
    } catch {
      return { ...this.defaults };
    }
  }

  put(settings: Settings): Settings {
    this.db
      .prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      )
      .run(KEY, JSON.stringify(settings));
    return this.get();
  }
}
