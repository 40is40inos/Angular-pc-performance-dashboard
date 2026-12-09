import { readFileSync } from "node:fs";
import type {
  HealthResponse,
  SensorsResponse,
  SnapshotEvent,
} from "@pc-dash/shared";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "./config";
import { createApp, type App } from "./server";
import { StreamHub, type SseClient } from "./stream-hub";

const tree: unknown = JSON.parse(
  readFileSync(
    new URL("../../fixtures/lhm-sample.synthetic.json", import.meta.url),
    "utf8",
  ),
);

let app: App | undefined;
afterEach(() => app?.server.close());

describe("agent routes", () => {
  it("reports stale health before LHM answers, live after", async () => {
    let up = false;
    app = createApp({
      config: loadConfig({}),
      logger: false,
      fetchJson: async () => {
        if (!up) throw new Error("down");
        return tree;
      },
    });
    await app.poller.pollOnce();
    let health = (
      await app.server.inject("/api/health")
    ).json<HealthResponse>();
    expect(health).toMatchObject({
      status: "stale",
      lastError: "down",
      sensorCount: 0,
    });

    up = true;
    await app.poller.pollOnce();
    health = (await app.server.inject("/api/health")).json<HealthResponse>();
    expect(health.status).toBe("live");

    const sensors = (
      await app.server.inject("/api/sensors")
    ).json<SensorsResponse>();
    expect(
      sensors.readings.find((r) => r.id === "/gpu-nvidia/0/temperature/1")
        ?.value,
    ).toBe(75.5);
  });

  it("streams snapshots over SSE", async () => {
    app = createApp({
      config: loadConfig({}),
      logger: false,
      fetchJson: async () => tree,
    });
    await app.poller.pollOnce();
    const address = await app.server.listen({ host: "127.0.0.1", port: 0 });

    const controller = new AbortController();
    const res = await fetch(`${address}/api/stream`, {
      signal: controller.signal,
    });
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    if (!res.body) throw new Error("no body");
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let text = "";
    while (!text.includes('"type":"snapshot"'))
      text += (await reader.read()).value ?? "";
    const data =
      text.split("\n").find((line) => line.startsWith("data: ")) ?? "";
    expect(
      (JSON.parse(data.slice(6)) as SnapshotEvent).readings.length,
    ).toBeGreaterThan(50);
    controller.abort();
  });
});

describe("StreamHub", () => {
  it("sends retry + initial event, broadcasts, and stops writing to removed clients", () => {
    const hub = new StreamHub(60_000);
    const chunks: string[] = [];
    const client: SseClient = {
      write: (c) => chunks.push(c) > 0,
      end: () => undefined,
    };
    const event: SnapshotEvent = {
      type: "snapshot",
      status: "live",
      ts: 1,
      readings: [],
    };

    hub.add(client, event);
    hub.broadcast(event);
    hub.remove(client);
    hub.broadcast(event);
    hub.close();

    expect(chunks).toEqual([
      "retry: 2000\n\n",
      `data: ${JSON.stringify(event)}\n\n`,
      `data: ${JSON.stringify(event)}\n\n`,
    ]);
    expect(hub.size).toBe(0);
  });
});
