import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { flattenLhm, parseLhmValue, type LhmNode } from "./lhm";

const fixture = JSON.parse(
  readFileSync(
    new URL("../../fixtures/lhm-sample.synthetic.json", import.meta.url),
    "utf8",
  ),
) as LhmNode;

describe("parseLhmValue", () => {
  it.each([
    ["45,0 °C", 45, "°C"],
    ["45.5 °C", 45.5, "°C"],
    ["5300,0 MHz", 5300, "MHz"],
    ["1.248,5 MHz", 1248.5, "MHz"],
    ["1,248.5 MHz", 1248.5, "MHz"],
    ["1,2 MB/s", 1.2, "MB/s"],
    ["-3,5 °C", -3.5, "°C"],
    ["12 RPM", 12, "RPM"],
    ["0,875 V", 0.875, "V"],
  ])("parses %s", (text, value, unit) => {
    expect(parseLhmValue(text)).toEqual({ value, unit });
  });

  it.each(["-", "", "   ", "Value", "NaN °C"])(
    "returns null value for %j",
    (text) => {
      expect(parseLhmValue(text).value).toBeNull();
    },
  );

  it("accepts plain numbers", () => {
    expect(parseLhmValue(42.5)).toEqual({ value: 42.5, unit: "" });
  });

  it("keeps the unit of a missing value when present", () => {
    expect(parseLhmValue("- RPM")).toEqual({ value: null, unit: "RPM" });
  });
});

describe("flattenLhm", () => {
  const readings = flattenLhm(fixture, 1000);
  const byId = (id: string) => readings.find((r) => r.id === id);

  it("returns only leaf sensors", () => {
    expect(readings.length).toBeGreaterThan(50);
    expect(
      readings.every((r) => r.name && r.hardware && r.unit !== undefined),
    ).toBe(true);
  });

  it("maps a sensor with SensorId and Type", () => {
    expect(byId("/intelcpu/0/temperature/0")).toEqual({
      id: "/intelcpu/0/temperature/0",
      hardware: "Intel Core i5-14600KF",
      name: "CPU Package",
      type: "temperature",
      unit: "°C",
      value: 71,
      min: expect.any(Number),
      max: expect.any(Number),
      ts: 1000,
    });
  });

  it("uses the direct parent hardware for nested chips", () => {
    expect(byId("/lpc/nct6687d/0/fan/0")?.hardware).toBe("Nuvoton NCT6687D");
  });

  it("maps LHM types to dashboard types", () => {
    expect(byId("/gpu-nvidia/0/smalldata/1")?.type).toBe("data");
    expect(byId("/gpu-nvidia/0/control/0")?.type).toBe("other");
    expect(byId("/gpu-nvidia/0/fan/0")?.type).toBe("fan");
  });

  it("keeps sensors with missing values as null", () => {
    const fan = byId("/lpc/nct6687d/0/fan/3");
    expect(fan?.value).toBeNull();
    expect(fan?.unit).toBe("RPM");
  });

  it("builds a path ID and infers type from the group when SensorId/Type are missing", () => {
    const nvme = readings.find(
      (r) =>
        r.hardware === "Samsung SSD 990 PRO 2TB" && r.name === "Temperature",
    );
    expect(nvme).toMatchObject({
      id: "/samsung-ssd-990-pro-2tb/temperatures/temperature",
      type: "temperature",
      value: 41,
    });
    const rate = readings.find((r) => r.name === "Read Rate");
    expect(rate?.type).toBe("other");
  });

  it("produces unique IDs", () => {
    expect(new Set(readings.map((r) => r.id)).size).toBe(readings.length);
  });

  it("survives malformed input", () => {
    expect(flattenLhm({} as LhmNode, 1)).toEqual([]);
    expect(
      flattenLhm({ Text: "x", Children: [null] } as unknown as LhmNode, 1),
    ).toEqual([]);
  });
});

// Runs once the real Phase 0 capture is added (fixtures/lhm-sample.json).
const realFixture = new URL("../../fixtures/lhm-sample.json", import.meta.url);
describe.runIf(existsSync(realFixture))(
  "flattenLhm on the real capture",
  () => {
    it("finds temperatures, clocks and powers with numeric values", () => {
      const readings = flattenLhm(
        JSON.parse(readFileSync(realFixture, "utf8")) as LhmNode,
        1,
      );
      for (const type of ["temperature", "clock", "power"] as const) {
        expect(readings.some((r) => r.type === type && r.value !== null)).toBe(
          true,
        );
      }
      expect(new Set(readings.map((r) => r.id)).size).toBe(readings.length);
    });
  },
);
