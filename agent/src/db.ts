import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS sensors (
    key INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    hardware TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    unit TEXT NOT NULL
  );
  -- Raw 1 s samples. Integer sensor keys + WITHOUT ROWID keep rows small (~150 sensors/s).
  CREATE TABLE IF NOT EXISTS samples (
    sensor INTEGER NOT NULL,
    ts INTEGER NOT NULL,
    value REAL NOT NULL,
    PRIMARY KEY (sensor, ts)
  ) WITHOUT ROWID;
  -- 1-minute averages of raw rows older than 24 h.
  CREATE TABLE IF NOT EXISTS samples_1m (
    sensor INTEGER NOT NULL,
    ts INTEGER NOT NULL,
    value REAL NOT NULL,
    PRIMARY KEY (sensor, ts)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS fps_sessions (
    id INTEGER PRIMARY KEY,
    process TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    frames INTEGER NOT NULL DEFAULT 0,
    avg_fps REAL,
    p1_low REAL,
    p01_low REAL,
    frametime_p50 REAL,
    p95 REAL,
    p99 REAL,
    notes TEXT NOT NULL DEFAULT '',
    tag TEXT NOT NULL DEFAULT ''
  );
  -- t_ms is relative to the session's first frame. swap_chain is a per-session index.
  CREATE TABLE IF NOT EXISTS frames (
    session_id INTEGER NOT NULL REFERENCES fps_sessions(id),
    swap_chain INTEGER NOT NULL,
    t_ms REAL NOT NULL,
    frametime_ms REAL NOT NULL
  );
  CREATE INDEX IF NOT EXISTS frames_by_session ON frames (session_id, t_ms);
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

/** Opens (and creates) the agent database. Use ":memory:" in tests. */
export function openDatabase(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
  db.exec(SCHEMA);
  return db;
}
