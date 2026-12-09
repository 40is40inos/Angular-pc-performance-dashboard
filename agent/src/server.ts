import type {
  HealthResponse,
  HistoryResponse,
  SensorsResponse,
  SnapshotEvent,
  StoredSensor,
} from "@pc-dash/shared";
import Fastify, {
  type FastifyInstance,
  type FastifyServerOptions,
} from "fastify";
import type { AgentConfig } from "./config";
import { openDatabase } from "./db";
import { LhmPoller, type FetchJson } from "./lhm-poller";
import { SampleStore } from "./sample-store";
import { StreamHub } from "./stream-hub";

export interface AppDeps {
  config: AgentConfig;
  fetchJson?: FetchJson;
  logger?: FastifyServerOptions["logger"];
}

export interface App {
  server: FastifyInstance;
  poller: LhmPoller;
  hub: StreamHub;
  store: SampleStore;
}

const MAINTENANCE_MS = 5 * 60_000;
const MAX_HISTORY_SENSORS = 20;

interface HistoryQuerystring {
  sensors: string;
  from: number;
  to: number;
  step?: number;
}

export function createApp({ config, fetchJson, logger = true }: AppDeps): App {
  const server = Fastify({ logger });
  const startedAt = Date.now();
  const hub = new StreamHub();
  const poller = new LhmPoller({
    url: config.lhmUrl,
    intervalMs: config.pollIntervalMs,
    maxBackoffMs: config.maxBackoffMs,
    timeoutMs: config.lhmTimeoutMs,
    log: server.log,
    fetchJson,
  });
  const db = openDatabase(config.dbPath);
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

  const maintain = () => {
    try {
      store.maintain(Date.now(), config);
    } catch (err) {
      server.log.error({ err }, "history maintenance failed");
    }
  };
  maintain();
  const maintenance = setInterval(maintain, MAINTENANCE_MS);
  maintenance.unref();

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
    hub.add(reply.raw, snapshot());
    request.raw.on("close", () => hub.remove(reply.raw));
  });

  server.addHook("onClose", async () => {
    poller.stop();
    hub.close();
    clearInterval(maintenance);
    db.close();
  });

  return { server, poller, hub, store };
}
