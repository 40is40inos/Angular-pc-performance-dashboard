import type { SensorReading, SnapshotEvent } from "@pc-dash/shared";
import {
  connectionOf,
  HISTORY_WINDOW_MS,
  initialTelemetryState,
  telemetryReducer,
  type TelemetryState,
} from "./telemetry.reducer";

const reading = (
  id: string,
  value: number | null,
  ts: number,
): SensorReading => ({
  id,
  hardware: "CPU",
  name: id,
  type: "temperature",
  unit: "°C",
  value,
  min: null,
  max: null,
  ts,
});

const snapshot = (
  ts: number,
  value: number,
  status: "live" | "stale" = "live",
): SnapshotEvent => ({
  type: "snapshot",
  status,
  ts,
  readings: [reading("/cpu/t/0", value, ts), reading("/cpu/t/1", null, ts)],
});

describe("telemetryReducer", () => {
  it("starts down with no data", () => {
    expect(connectionOf(initialTelemetryState)).toBe("down");
    expect(initialTelemetryState.readings.size).toBe(0);
  });

  it("indexes readings by id and appends a history point", () => {
    const state = telemetryReducer(initialTelemetryState, snapshot(1000, 50));
    expect(state.readings.get("/cpu/t/0")?.value).toBe(50);
    expect(state.history).toHaveLength(1);
    expect(state.history[0].values.get("/cpu/t/0")).toBe(50);
    expect(state.history[0].values.get("/cpu/t/1")).toBeNull();
    expect(state.lastTs).toBe(1000);
    expect(connectionOf(state)).toBe("live");
  });

  it("keeps only the last 5 minutes of history", () => {
    let state: TelemetryState = initialTelemetryState;
    for (let t = 0; t <= HISTORY_WINDOW_MS + 10_000; t += 1000)
      state = telemetryReducer(state, snapshot(t, 1));
    const first = state.history[0].ts;
    const last = state.history.at(-1)?.ts ?? 0;
    expect(last - first).toBeLessThanOrEqual(HISTORY_WINDOW_MS);
    expect(state.history.length).toBe(HISTORY_WINDOW_MS / 1000 + 1);
  });

  it("does not add a history point for a repeated stale snapshot", () => {
    let state = telemetryReducer(initialTelemetryState, snapshot(1000, 50));
    state = telemetryReducer(state, {
      ...snapshot(1000, 50, "stale"),
      ts: 3000,
    });
    expect(state.history).toHaveLength(1);
    expect(connectionOf(state)).toBe("stale");
  });

  it("goes down when the stream drops and recovers on the next snapshot", () => {
    let state = telemetryReducer(initialTelemetryState, snapshot(1000, 50));
    state = telemetryReducer(state, { type: "connection", state: "down" });
    expect(connectionOf(state)).toBe("down");
    expect(state.readings.size).toBe(2);
    state = telemetryReducer(state, snapshot(2000, 51));
    expect(connectionOf(state)).toBe("live");
  });

  it("tracks the recorder and the latest live FPS, and clears FPS when recording ends", () => {
    let state = telemetryReducer(initialTelemetryState, {
      type: "session",
      state: "recording",
      session: null,
      error: null,
    });
    expect(state.recorder?.state).toBe("recording");
    state = telemetryReducer(state, {
      type: "fps",
      sessionId: 1,
      ts: 1,
      fps: 240,
      maxFrametimeMs: 6,
    });
    expect(state.fps?.fps).toBe(240);
    state = telemetryReducer(state, {
      type: "session",
      state: "idle",
      session: null,
      error: null,
    });
    expect(state.fps).toBeNull();
  });

  it("returns a new state object on every change (signals compare by reference)", () => {
    const a = telemetryReducer(initialTelemetryState, snapshot(1000, 50));
    const b = telemetryReducer(a, snapshot(2000, 51));
    expect(b).not.toBe(a);
    expect(b.history).not.toBe(a.history);
    expect(a.history).toHaveLength(1);
  });
});
