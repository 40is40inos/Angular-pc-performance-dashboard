import {
  flattenLhm,
  type AgentStatus,
  type LhmNode,
  type SensorReading,
  type SnapshotEvent,
} from "@pc-dash/shared";
import type { FastifyBaseLogger } from "fastify";

export type FetchJson = (url: string, signal: AbortSignal) => Promise<unknown>;

export const fetchJson: FetchJson = async (url, signal) => {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`LHM answered HTTP ${res.status}`);
  return res.json();
};

export interface LhmPollerOptions {
  url: string;
  intervalMs: number;
  maxBackoffMs: number;
  timeoutMs: number;
  log: Pick<FastifyBaseLogger, "info" | "warn">;
  fetchJson?: FetchJson;
  now?: () => number;
}

/**
 * Polls LHM's /data.json. Never throws: on failure it marks itself `stale`, keeps the last readings
 * and retries with exponential backoff (interval × 2^failures, capped at maxBackoffMs).
 */
export class LhmPoller {
  status: AgentStatus = "stale";
  readings: SensorReading[] = [];
  lastPollTs: number | null = null;
  lastError: string | null = null;

  private failures = 0;
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private readonly listeners = new Set<(event: SnapshotEvent) => void>();
  private readonly fetchJson: FetchJson;
  private readonly now: () => number;

  constructor(private readonly options: LhmPollerOptions) {
    this.fetchJson = options.fetchJson ?? fetchJson;
    this.now = options.now ?? Date.now;
  }

  onSnapshot(listener: (event: SnapshotEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.tick();
  }

  stop(): void {
    this.running = false;
    clearTimeout(this.timer);
  }

  setIntervalMs(ms: number): void {
    this.options.intervalMs = ms;
  }

  /** Delay before the next poll: the interval when healthy, exponential backoff while failing. */
  nextDelayMs(): number {
    const { intervalMs, maxBackoffMs } = this.options;
    return this.failures === 0
      ? intervalMs
      : Math.min(intervalMs * 2 ** this.failures, maxBackoffMs);
  }

  async pollOnce(): Promise<SnapshotEvent> {
    const ts = this.now();
    try {
      const tree = await this.fetchJson(
        this.options.url,
        AbortSignal.timeout(this.options.timeoutMs),
      );
      const readings = flattenLhm(tree as LhmNode, ts);
      if (readings.length === 0) throw new Error("LHM returned no sensors");
      if (this.status === "stale")
        this.options.log.info({ sensors: readings.length }, "LHM is live");
      this.readings = readings;
      this.status = "live";
      this.lastPollTs = ts;
      this.lastError = null;
      this.failures = 0;
    } catch (err) {
      this.failures++;
      this.lastError = err instanceof Error ? err.message : String(err);
      if (this.status === "live" || this.failures === 1) {
        this.options.log.warn(
          { err: this.lastError, url: this.options.url },
          "LHM unreachable, marking stale",
        );
      }
      this.status = "stale";
    }
    const event: SnapshotEvent = {
      type: "snapshot",
      status: this.status,
      ts,
      readings: this.readings,
    };
    for (const listener of this.listeners) listener(event);
    return event;
  }

  private async tick(): Promise<void> {
    try {
      await this.pollOnce();
    } catch (err) {
      // A failing listener must not stop the poll loop.
      this.options.log.warn({ err }, "snapshot listener failed");
    } finally {
      if (this.running)
        this.timer = setTimeout(() => void this.tick(), this.nextDelayMs());
    }
  }
}
