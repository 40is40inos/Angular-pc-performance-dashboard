import { fileURLToPath } from "node:url";

export interface AgentConfig {
  host: string;
  port: number;
  lhmUrl: string;
  pollIntervalMs: number;
  /** Upper bound for the retry delay while LHM is unreachable. */
  maxBackoffMs: number;
  lhmTimeoutMs: number;
  /** SQLite file; ":memory:" for tests. */
  dbPath: string;
  rawHours: number;
  retentionDays: number;
  presentmonPath: string;
}

const int = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AgentConfig {
  return {
    // Fixed on purpose: the agent must only listen on loopback (CLAUDE.md).
    host: "127.0.0.1",
    port: int(env["PORT"], 8090),
    lhmUrl: env["LHM_URL"] ?? "http://localhost:8085/data.json",
    pollIntervalMs: int(env["POLL_MS"], 1000),
    maxBackoffMs: int(env["MAX_BACKOFF_MS"], 30_000),
    lhmTimeoutMs: int(env["LHM_TIMEOUT_MS"], 2000),
    // agent/data/ both from src/ (dev) and dist/ (bundled).
    dbPath:
      env["DB_PATH"] ??
      fileURLToPath(new URL("../data/pcdash.db", import.meta.url)),
    rawHours: int(env["RAW_HOURS"], 24),
    retentionDays: int(env["RETENTION_DAYS"], 7),
    // <repo>/tools/PresentMon.exe, both from src/ and dist/.
    presentmonPath:
      env["PRESENTMON_PATH"] ??
      fileURLToPath(new URL("../../tools/PresentMon.exe", import.meta.url)),
  };
}
