import type { FpsSession } from "@pc-dash/shared";
import { compareStats, percentileCurve, verdictOf } from "./compare-stats";

const base: FpsSession = {
  id: 1,
  process: "game.exe",
  startedAt: 0,
  endedAt: 1,
  frames: 1,
  avgFps: 100,
  p1Low: 80,
  p01Low: null,
  frametimeP50: 10,
  frametimeP95: 12,
  frametimeP99: 14,
  tag: "",
  notes: "",
};

describe("compareStats", () => {
  it("computes deltas and judges them by direction", () => {
    const rows = compareStats(base, {
      ...base,
      avgFps: 110,
      frametimeP99: 15,
      p1Low: 80.2,
    });
    const byLabel = new Map(rows.map((r) => [r.label, r]));
    expect(byLabel.get("Avg FPS")).toMatchObject({
      delta: 10,
      pct: 10,
      verdict: "better",
    });
    expect(byLabel.get("Frame time p99")?.verdict).toBe("worse");
    expect(byLabel.get("1% low")?.verdict).toBe("same"); // 0.25 % is noise
    expect(byLabel.get("0.1% low")).toMatchObject({
      delta: null,
      verdict: "same",
    });
  });

  it("treats lower frame time as better", () => {
    expect(verdictOf(-5, false)).toBe("better");
    expect(verdictOf(5, true)).toBe("better");
  });
});

describe("percentileCurve", () => {
  it("is monotonic and ends at the slowest frame", () => {
    const curve = percentileCurve([5, 1, 3, 2, 4]);
    expect(curve[0]).toEqual([0, 1]);
    expect(curve.at(-1)).toEqual([100, 5]);
    expect(curve.every(([, v], i) => i === 0 || v >= curve[i - 1][1])).toBe(
      true,
    );
  });
});
