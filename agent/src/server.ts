import {
  DEFAULT_REFRESH_HZ,
  type HealthResponse,
  type HistoryResponse,
  type SensorsResponse,
  type SnapshotEvent,
  type StoredSensor,
} from "@pc-dash/shared";
import { spawn as nodeSpawn } from "node:child_process";
import Fastify, {
  type FastifyInstance,
  type FastifyServerOptions,
} from "fastify";
import type { AgentConfig } from "./config";
import { openDatabase } from "./db";
import { LhmPoller, type FetchJson } from "./lhm-poller";
import { SampleStore } from "./sample-store";
import { type SpawnFn, SessionRecorder } from "./session-recorder";
import { registerSessionRoutes } from "./session-routes";
import { SessionStore } from "./session-store";
import { registerSettingsRoutes } from "./settings-routes";
import { SettingsStore } from "./settings-store";
import { StreamHub } from "./stream-hub";

export interface AppDeps {
  config: AgentConfig;
  fetchJson?: FetchJson;
  logger?: FastifyServerOptions["logger"];
  spawn?: SpawnFn;
}

export interface App {
  server: FastifyInstance;
  poller: LhmPoller;
  hub: StreamHub;
  store: SampleStore;
  recorder: SessionRecorder;
}

const MAINTENANCE_MS = 5 * 60_000;
const MAX_HISTORY_SENSORS = 20;

interface HistoryQuerystring {
  sensors: string;
  from: number;
  to: number;
  step?: number;
}

export function createApp({
  config,
  fetchJson,
  logger = true,
  spawn = (command, args) => nodeSpawn(command, args, { windowsHide: true }),
}: AppDeps): App {
  const server = Fastify({ logger });
  const startedAt = Date.now();
  const hub = new StreamHub();
  const db = openDatabase(config.dbPath);
  // Env config gives the defaults; values saved on the Settings page win.
  const settings = new SettingsStore(db, {
    pinnedTiles: null,
    thresholds: {},
    pollMs: config.pollIntervalMs,
    retentionDays: config.retentionDays,
    refreshHz: DEFAULT_REFRESH_HZ,
  });
  const poller = new LhmPoller({
    url: config.lhmUrl,
    intervalMs: settings.get().pollMs,
    maxBackoffMs: config.maxBackoffMs,
    timeoutMs: config.lhmTimeoutMs,
    log: server.log,
    fetchJson,
  });
  const store = new SampleStore(db);

  let lastStoredTs = 0;
  poller.onSnapshot((event) => {
    hub.broadcast(event);
    // Stale snapshots repeat old readings; store only fresh polls.
    if (event.status !== "live" || event.ts <= lastStoredTs) return;
    lastStoredTs = event.ts;
    try {
      store.write(event.readings);
    } catch (err) {
      server.log.error({ err }, "failed to store samples");
    }
  });

  const sessions = new SessionStore(db);
  sessions.closeAbandoned(Date.now());
  const recorder = new SessionRecorder({
    presentmonPath: config.presentmonPath,
    store: sessions,
    spawn,
    log: server.log,
    onStatus: (status) => hub.broadcast({ type: "session", ...status }),
    onFps: (event) => hub.broadcast(event),
  });
  registerSessionRoutes(server, recorder, sessions);

  const maintain = () => {
    try {
      const { retentionDays } = settings.get();
      store.maintain(Date.now(), { rawHours: config.rawHours, retentionDays });
    } catch (err) {
      server.log.error({ err }, "history maintenance failed");
    }
  };
  maintain();
  const maintenance = setInterval(maintain, MAINTENANCE_MS);
  maintenance.unref();

  registerSettingsRoutes(server, settings, (saved) => {
    poller.setIntervalMs(saved.pollMs);
    maintain(); // apply a shorter retention now, not in 5 minutes
  });

  const snapshot = (): SnapshotEvent => ({
    type: "snapshot",
    status: poller.status,
    ts: poller.lastPollTs ?? Date.now(),
    readings: poller.readings,
  });

  server.get("/api/health", async (): Promise<HealthResponse> => ({
    status: poller.status,
    lastPollTs: poller.lastPollTs,
    lastError: poller.lastError,
    sensorCount: poller.readings.length,
    uptimeS: Math.round((Date.now() - startedAt) / 1000),
  }));

  server.get("/api/sensors", async (): Promise<SensorsResponse> => ({
    status: poller.status,
    readings: poller.readings,
  }));

  server.get("/api/history/sensors", async (): Promise<StoredSensor[]> =>
    store.sensors(),
  );

  server.get<{ Querystring: HistoryQuerystring }>(
    "/api/history",
    {
      schema: {
        querystring: {
          type: "object",
          required: ["sensors", "from", "to"],
          properties: {
            sensors: { type: "string", minLength: 1, maxLength: 4000 },
            from: { type: "integer", minimum: 0 },
            to: { type: "integer", minimum: 0 },
            step: { type: "integer", minimum: 1000 },
          },
        },
      },
    },
    async (request, reply): Promise<HistoryResponse | undefined> => {
      const { sensors, from, to, step = 1000 } = request.query;
      if (to <= from) {
        await reply.code(400).send({ message: "`to` must be after `from`" });
        return;
      }
      const ids = [...new Set(sensors.split(",").filter(Boolean))];
      if (ids.length > MAX_HISTORY_SENSORS) {
        await reply
          .code(400)
          .send({ message: `At most ${MAX_HISTORY_SENSORS} sensors` });
        return;
      }
      return store.history({ ids, from, to, stepMs: step });
    },
  );

  server.get("/api/stream", (request, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    hub.add(reply.raw, snapshot(), {
      type: "session",
      ...recorder.current(),
    });
    request.raw.on("close", () => hub.remove(reply.raw));
  });

  server.addHook("onClose", async () => {
    poller.stop();
    if (recorder.current().state === "recording") recorder.stop();
    hub.close();
    clearInterval(maintenance);
    db.close();
  });

  return { server, poller, hub, store, recorder };
}
