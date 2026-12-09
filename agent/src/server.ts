import type {
  HealthResponse,
  SensorsResponse,
  SnapshotEvent,
} from "@pc-dash/shared";
import Fastify, {
  type FastifyInstance,
  type FastifyServerOptions,
} from "fastify";
import type { AgentConfig } from "./config";
import { LhmPoller, type FetchJson } from "./lhm-poller";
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
  poller.onSnapshot((event) => hub.broadcast(event));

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
  });

  return { server, poller, hub };
}
