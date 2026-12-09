import type { SensorReading } from "@pc-dash/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "./db";
import { SampleStore } from "./sample-store";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const reading = (
  id: string,
  value: number | null,
  ts: number,
): SensorReading => ({
  id,
  hardware: "CPU",
  name: id.split("/").at(-1) ?? id,
  type: "temperature",
  unit: "°C",
  value,
  min: null,
  max: null,
  ts,
});

let store: SampleStore;
beforeEach(() => {
  store = new SampleStore(openDatabase(":memory:"));
});

describe("SampleStore", () => {
  it("stores readings and lists sensor metadata, skipping null values", () => {
    store.write([reading("/cpu/a", 50, 1000), reading("/cpu/b", null, 1000)]);
    expect(store.sensors().map((s) => s.id)).toEqual(["/cpu/a", "/cpu/b"]);
    const res = store.history({
      ids: ["/cpu/a", "/cpu/b"],
      from: 0,
      to: 2000,
      stepMs: 1000,
    });
    expect(res.series.find((s) => s.id === "/cpu/a")?.points).toEqual([
      [1000, 50],
    ]);
    expect(res.series.find((s) => s.id === "/cpu/b")?.points).toEqual([]);
  });

  it("averages into step buckets and ignores unknown ids", () => {
    for (let ts = 0; ts < 10_000; ts += 1000)
      store.write([reading("/cpu/a", ts / 1000, ts)]);
    const res = store.history({
      ids: ["/cpu/a", "/nope"],
      from: 0,
      to: 9999,
      stepMs: 5000,
    });
    expect(res.series).toHaveLength(1);
    expect(res.series[0].points).toEqual([
      [0, 2],
      [5000, 7],
    ]);
  });

  it("caps the number of points by raising the step", () => {
    const res = store.history({
      ids: ["/cpu/a"],
      from: 0,
      to: 7 * DAY,
      stepMs: 1000,
      maxPoints: 1000,
    });
    expect(res.stepMs).toBeGreaterThanOrEqual((7 * DAY) / 1000);
  });

  it("rolls raw rows older than 24 h into 1-minute averages and keeps the series continuous", () => {
    const now = 3 * DAY;
    const old = now - 2 * DAY; // minute-aligned
    store.write([reading("/cpu/a", 10, old)]);
    store.write([reading("/cpu/a", 20, old + 30_000)]);
    store.write([reading("/cpu/a", 99, now - HOUR)]);

    store.maintain(now, { rawHours: 24, retentionDays: 7 });

    expect(store.counts()).toEqual({ raw: 1, minute: 1 });
    const res = store.history({
      ids: ["/cpu/a"],
      from: 0,
      to: now,
      stepMs: MIN,
      maxPoints: 10_000,
    });
    expect(res.series[0].points).toEqual([
      [old, 15],
      [now - HOUR, 99],
    ]);
  });

  it("deletes 1-minute rows past retention", () => {
    const now = 30 * DAY;
    store.write([reading("/cpu/a", 1, now - 10 * DAY)]);
    store.write([reading("/cpu/a", 2, now - 3 * DAY)]);
    store.maintain(now, { rawHours: 24, retentionDays: 7 });
    expect(store.counts()).toEqual({ raw: 0, minute: 1 });
  });

  it("ignores a duplicate timestamp instead of throwing", () => {
    store.write([reading("/cpu/a", 1, 1000)]);
    expect(() => store.write([reading("/cpu/a", 2, 1000)])).not.toThrow();
  });
});
