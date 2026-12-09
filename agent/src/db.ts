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
`;

/** Opens (and creates) the agent database. Use ":memory:" in tests. */
export function openDatabase(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
  db.exec(SCHEMA);
  return db;
}
