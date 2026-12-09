import type {
  HistoryResponse,
  SensorReading,
  StoredSensor,
} from "@pc-dash/shared";
import type { DatabaseSync, StatementSync } from "node:sqlite";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export interface HistoryQuery {
  ids: string[];
  from: number;
  to: number;
  stepMs: number;
  maxPoints?: number;
}

export interface RetentionOptions {
  /** Raw rows older than this are rolled into 1-minute averages. */
  rawHours: number;
  /** 1-minute rows older than this are deleted. */
  retentionDays: number;
}

/** Writes 1 s samples, downsamples old data, and answers history queries. */
export class SampleStore {
  private readonly keys = new Map<string, number>();
  private readonly upsertSensor: StatementSync;
  private readonly insertSample: StatementSync;
  private readonly historyBuckets: StatementSync;

  constructor(private readonly db: DatabaseSync) {
    this.upsertSensor = db.prepare(
      `INSERT INTO sensors (id, hardware, name, type, unit) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET hardware = excluded.hardware, name = excluded.name,
         type = excluded.type, unit = excluded.unit
       RETURNING key`,
    );
    this.insertSample = db.prepare(
      "INSERT OR IGNORE INTO samples (sensor, ts, value) VALUES (?, ?, ?)",
    );
    // Raw and 1-minute rows are merged, then averaged into `step` buckets.
    this.historyBuckets = db.prepare(
      `SELECT (ts / CAST($step AS INTEGER)) * $step AS t, AVG(value) AS v FROM (
         SELECT ts, value FROM samples WHERE sensor = $key AND ts BETWEEN $from AND $to
         UNION ALL
         SELECT ts, value FROM samples_1m WHERE sensor = $key AND ts BETWEEN $from AND $to
       ) GROUP BY t ORDER BY t`,
    );
    for (const row of db.prepare("SELECT key, id FROM sensors").all())
      this.keys.set(String(row["id"]), Number(row["key"]));
  }

  /** One transaction per poll: ~150 inserts commit as one disk write. */
  write(readings: readonly SensorReading[]): void {
    this.db.exec("BEGIN");
    try {
      for (const r of readings) {
        const key = this.keyFor(r);
        if (r.value !== null) this.insertSample.run(key, r.ts, r.value);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  maintain(now: number, { rawHours, retentionDays }: RetentionOptions): void {
    // Minute-aligned cutoff, so every rolled-up minute is complete.
    const rawCutoff = Math.floor((now - rawHours * HOUR) / MINUTE) * MINUTE;
    this.db.exec("BEGIN");
    try {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO samples_1m (sensor, ts, value)
           SELECT sensor, (ts / ${MINUTE}) * ${MINUTE}, AVG(value) FROM samples
           WHERE ts < ? GROUP BY sensor, ts / ${MINUTE}`,
        )
        .run(rawCutoff);
      this.db.prepare("DELETE FROM samples WHERE ts < ?").run(rawCutoff);
      this.db
        .prepare("DELETE FROM samples_1m WHERE ts < ?")
        .run(now - retentionDays * DAY);
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  sensors(): StoredSensor[] {
    return this.db
      .prepare(
        "SELECT id, hardware, name, type, unit FROM sensors ORDER BY key",
      )
      .all() as unknown as StoredSensor[];
  }

  history({
    ids,
    from,
    to,
    stepMs,
    maxPoints = 2000,
  }: HistoryQuery): HistoryResponse {
    const step = Math.max(stepMs, Math.ceil((to - from) / maxPoints), 1);
    const meta = new Map(this.sensors().map((s) => [s.id, s]));
    const series = ids
      .filter((id) => this.keys.has(id))
      .map((id) => {
        const rows = this.historyBuckets.all({
          step,
          key: this.keys.get(id) ?? -1,
          from,
          to,
        });
        const sensor = meta.get(id) as StoredSensor;
        return {
          ...sensor,
          points: rows.map((r): [number, number] => [
            Number(r["t"]),
            Math.round(Number(r["v"]) * 1000) / 1000,
          ]),
        };
      });
    return { from, to, stepMs: step, series };
  }

  counts(): { raw: number; minute: number } {
    const count = (table: string) =>
      Number(
        this.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.["n"],
      );
    return { raw: count("samples"), minute: count("samples_1m") };
  }

  private keyFor(r: SensorReading): number {
    const known = this.keys.get(r.id);
    if (known !== undefined) return known;
    const row = this.upsertSensor.get(r.id, r.hardware, r.name, r.type, r.unit);
    const key = Number(row?.["key"]);
    this.keys.set(r.id, key);
    return key;
  }
}
