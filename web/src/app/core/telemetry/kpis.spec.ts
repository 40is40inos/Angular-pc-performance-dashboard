import { flattenLhm, type LhmNode, type SensorReading } from "@pc-dash/shared";
import fixture from "../../../../../fixtures/lhm-sample.synthetic.json";
import {
  aggregate,
  KPI_DEFINITIONS,
  levelOf,
  resolveKpis,
  type Kpi,
} from "./kpis";

const readings = flattenLhm(fixture as LhmNode, 1);
const kpis = new Map(resolveKpis(readings).map((k) => [k.key, k]));
const kpi = (key: Kpi["key"]) => kpis.get(key);

describe("resolveKpis on the fixture", () => {
  it("finds all 11 tiles", () => {
    expect(KPI_DEFINITIONS).toHaveLength(11);
    for (const def of KPI_DEFINITIONS)
      expect(kpi(def.key)?.value, def.key).not.toBeNull();
  });

  it("picks CPU package temp and hottest core", () => {
    expect(kpi("cpuPackageTemp")).toMatchObject({
      value: 71,
      unit: "°C",
      sensorIds: ["/intelcpu/0/temperature/0"],
    });
    const hottest = kpi("cpuHottestCore");
    const coreTemps = readings.filter(
      (r) =>
        r.hardware.includes("Intel") &&
        /^[PE]-Core #\d+$/.test(r.name) &&
        r.type === "temperature",
    );
    expect(hottest?.value).toBe(
      Math.max(...coreTemps.map((r) => r.value ?? 0)),
    );
  });

  it("averages P-core and E-core clocks separately", () => {
    expect(kpi("pCoreClock")?.sensorIds).toHaveLength(6);
    expect(kpi("eCoreClock")?.sensorIds).toHaveLength(8);
    expect(kpi("eCoreClock")?.value).toBe(4000);
  });

  it("prefers the CPU Vcore over the motherboard one", () => {
    expect(kpi("vcore")?.sensorIds).toEqual(["/intelcpu/0/voltage/0"]);
  });

  it("maps GPU sensors", () => {
    expect(kpi("gpuTemp")?.value).toBe(63);
    expect(kpi("gpuHotspot")?.value).toBe(75.5);
    expect(kpi("gpuClock")?.value).toBe(2752);
    expect(kpi("gpuPower")?.value).toBe(212.3);
    expect(kpi("fanRpm")?.value).toBe(1210);
  });

  it("colours by threshold", () => {
    expect(kpi("cpuPackageTemp")?.level).toBe("ok");
    expect(kpi("gpuClock")?.level).toBe("none");
  });
});

describe("resolveKpis edge cases", () => {
  it("returns a null tile when no sensor matches", () => {
    const tiles = resolveKpis([]);
    expect(tiles).toHaveLength(11);
    expect(
      tiles.every(
        (t) =>
          t.value === null && t.level === "none" && t.sensorIds.length === 0,
      ),
    ).toBe(true);
  });

  it('falls back to "CPU Core #n" clocks on non-hybrid CPUs', () => {
    const r = (name: string, value: number): SensorReading => ({
      id: `/amdcpu/0/clock/${name}`,
      hardware: "AMD Ryzen 7 7800X3D",
      name,
      type: "clock",
      unit: "MHz",
      value,
      min: null,
      max: null,
      ts: 1,
    });
    const tiles = resolveKpis([r("Core #1", 5000), r("Core #2", 4800)]);
    expect(tiles.find((t) => t.key === "pCoreClock")?.value).toBe(4900);
    expect(tiles.find((t) => t.key === "eCoreClock")?.value).toBeNull();
  });

  it("applies threshold overrides", () => {
    const tiles = resolveKpis(readings, {
      cpuPackageTemp: { warn: 60, crit: 70 },
    });
    expect(tiles.find((t) => t.key === "cpuPackageTemp")?.level).toBe("crit");
  });
});

describe("helpers", () => {
  it("aggregates ignoring nulls", () => {
    expect(aggregate("max", [1, null, 3])).toBe(3);
    expect(aggregate("avg", [1, null, 3])).toBe(2);
    expect(aggregate("first", [null, 2])).toBe(2);
    expect(aggregate("avg", [null])).toBeNull();
  });

  it("computes levels", () => {
    expect(levelOf(79, { warn: 80, crit: 90 })).toBe("ok");
    expect(levelOf(80, { warn: 80, crit: 90 })).toBe("warn");
    expect(levelOf(95, { warn: 80, crit: 90 })).toBe("crit");
    expect(levelOf(null, { warn: 80, crit: 90 })).toBe("none");
    expect(levelOf(50, undefined)).toBe("none");
  });
});
