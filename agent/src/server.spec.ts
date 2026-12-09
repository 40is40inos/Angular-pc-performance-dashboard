import { readFileSync } from "node:fs";
import type {
  HealthResponse,
  HistoryResponse,
  SensorsResponse,
  Settings,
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

const testConfig = { ...loadConfig({}), dbPath: ":memory:" };

let app: App | undefined;
afterEach(() => app?.server.close());

describe("agent routes", () => {
  it("reports stale health before LHM answers, live after", async () => {
    let up = false;
    app = createApp({
      config: testConfig,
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
      config: testConfig,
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

describe("history routes", () => {
  it("stores live polls and serves them back", async () => {
    let now = 1_000_000;
    app = createApp({
      config: testConfig,
      logger: false,
      fetchJson: async () => tree,
    });
    for (let i = 0; i < 3; i++, now += 1000) {
      const event = await app.poller.pollOnce();
      // pollOnce stamps Date.now(); force distinct timestamps for the test.
      app.store.write(event.readings.map((r) => ({ ...r, ts: now })));
    }
    const sensors = (await app.server.inject("/api/history/sensors")).json<
      { id: string }[]
    >();
    expect(sensors.length).toBeGreaterThan(50);

    const res = await app.server.inject(
      "/api/history?sensors=/intelcpu/0/temperature/0&from=0&to=2000000&step=1000",
    );
    expect(res.statusCode).toBe(200);
    const body = res.json<HistoryResponse>();
    expect(body.series[0]).toMatchObject({ name: "CPU Package", unit: "°C" });
    expect(body.series[0].points.length).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ["missing params", "/api/history"],
    ["bad numbers", "/api/history?sensors=a&from=x&to=1"],
    ["to before from", "/api/history?sensors=a&from=10&to=5"],
    ["step too small", "/api/history?sensors=a&from=0&to=5&step=10"],
    [
      "too many sensors",
      `/api/history?sensors=${Array.from({ length: 21 }, (_, i) => i).join(",")}&from=0&to=5`,
    ],
  ])("rejects %s with 400", async (_name, url) => {
    app = createApp({ config: testConfig, logger: false });
    expect((await app.server.inject(url)).statusCode).toBe(400);
  });
});

describe("session routes", () => {
  it("lists, reads, patches and validates sessions", async () => {
    app = createApp({ config: testConfig, logger: false });
    const status = await app.server.inject("/api/sessions/current");
    expect(status.json()).toEqual({
      state: "idle",
      session: null,
      error: null,
    });

    // PresentMon is not installed in tests: start fails cleanly with 503.
    const start = await app.server.inject({
      method: "POST",
      url: "/api/sessions/start",
      payload: { process: "cs2.exe" },
    });
    expect(start.statusCode).toBe(503);
    expect(start.json<{ message: string }>().message).toMatch(/not found/);

    const bad = await app.server.inject({
      method: "POST",
      url: "/api/sessions/start",
      payload: { process: "x" },
    });
    expect(bad.statusCode).toBe(400);
    expect(
      (await app.server.inject({ method: "POST", url: "/api/sessions/stop" }))
        .statusCode,
    ).toBe(409);
    expect((await app.server.inject("/api/sessions/99")).statusCode).toBe(404);
    expect((await app.server.inject("/api/sessions/abc")).statusCode).toBe(400);

    const created = app.recorder["options"].store.create("cs2.exe", 1);
    const patched = await app.server.inject({
      method: "PATCH",
      url: `/api/sessions/${created.id}`,
      payload: { tag: "stock" },
    });
    expect(patched.json()).toMatchObject({ tag: "stock", notes: "" });
    expect((await app.server.inject("/api/sessions")).json()).toHaveLength(1);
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

describe("settings routes", () => {
  const valid = {
    pinnedTiles: ["gpuTemp", "cpuPackageTemp"],
    thresholds: { gpuTemp: { warn: 75, crit: 85 } },
    pollMs: 2000,
    retentionDays: 14,
    refreshHz: 144,
  };

  it("serves defaults, saves, and applies the poll interval", async () => {
    app = createApp({
      config: testConfig,
      logger: false,
      fetchJson: async () => tree,
    });
    const defaults = (
      await app.server.inject("/api/settings")
    ).json<Settings>();
    expect(defaults).toMatchObject({
      pinnedTiles: null,
      thresholds: {},
      pollMs: testConfig.pollIntervalMs,
      retentionDays: testConfig.retentionDays,
    });

    const put = await app.server.inject({
      method: "PUT",
      url: "/api/settings",
      payload: valid,
    });
    expect(put.statusCode).toBe(200);
    expect((await app.server.inject("/api/settings")).json()).toEqual(valid);
    expect(app.poller.nextDelayMs()).toBe(2000);
  });

  it("rejects out-of-range values and warn >= crit", async () => {
    app = createApp({
      config: testConfig,
      logger: false,
      fetchJson: async () => tree,
    });
    const tooFast = await app.server.inject({
      method: "PUT",
      url: "/api/settings",
      payload: { ...valid, pollMs: 10 },
    });
    expect(tooFast.statusCode).toBe(400);
    const inverted = await app.server.inject({
      method: "PUT",
      url: "/api/settings",
      payload: { ...valid, thresholds: { gpuTemp: { warn: 90, crit: 80 } } },
    });
    expect(inverted.statusCode).toBe(400);
    expect(inverted.json<{ message: string }>().message).toContain("gpuTemp");
  });
});
