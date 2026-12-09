import { DEFAULT_SETTINGS } from "@pc-dash/shared";
import { KPI_DEFINITIONS } from "../../core/telemetry/kpis";
import { fromModel, toModel } from "./settings-model";

describe("settings model", () => {
  it("round-trips the defaults to an empty override set", () => {
    const model = toModel(DEFAULT_SETTINGS);
    expect(model.tiles.every((t) => t.shown)).toBe(true);
    expect(model.thresholds.length).toBeGreaterThan(0);
    expect(fromModel(model)).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps pinned order, lists hidden tiles last, and stores only changed thresholds", () => {
    const model = toModel({
      ...DEFAULT_SETTINGS,
      pinnedTiles: ["gpuTemp", "cpuPackageTemp", "unknownKey"],
      thresholds: { gpuTemp: { warn: 70, crit: 80 } },
    });
    expect(model.tiles.slice(0, 3).map((t) => [t.key, t.shown])).toEqual([
      ["gpuTemp", true],
      ["cpuPackageTemp", true],
      [KPI_DEFINITIONS[1].key, false],
    ]);
    expect(model.thresholds.find((t) => t.key === "gpuTemp")).toMatchObject({
      warn: 70,
      crit: 80,
      unit: "°C",
    });
    const saved = fromModel(model);
    expect(saved.pinnedTiles).toEqual(["gpuTemp", "cpuPackageTemp"]);
    expect(saved.thresholds).toEqual({ gpuTemp: { warn: 70, crit: 80 } });
  });
});
