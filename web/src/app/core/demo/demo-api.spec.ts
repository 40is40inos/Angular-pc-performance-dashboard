import { flattenLhm, type LhmNode } from "@pc-dash/shared";
import fixture from "../../../../../fixtures/lhm-sample.synthetic.json";
import { demoHistory } from "./demo-api";

const base = flattenLhm(fixture as LhmNode, 0);

describe("demoHistory", () => {
  it("returns one series per known id with step-aligned points", () => {
    const res = demoHistory(
      base,
      ["/intelcpu/0/temperature/0", "/unknown"],
      0,
      60_000,
      10_000,
    );
    expect(res.series).toHaveLength(1);
    expect(res.series[0].points.map(([t]) => t)).toEqual([
      0, 10_000, 20_000, 30_000, 40_000, 50_000, 60_000,
    ]);
  });

  it("raises the step to cap the point count", () => {
    const res = demoHistory(
      base,
      ["/intelcpu/0/temperature/0"],
      0,
      7 * 86_400_000,
      1000,
    );
    expect(res.series[0].points.length).toBeLessThanOrEqual(2001);
  });
});
