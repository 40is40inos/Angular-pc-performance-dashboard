import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  computeFpsStats,
  dominantSwapChain,
  fpsHistogram,
  percentile,
} from "./fps-stats";
import { parsePresentMonCsv } from "./presentmon";

describe("percentile", () => {
  it("interpolates linearly between ranks", () => {
    const sorted = [1, 2, 3, 4, 5];
    expect(percentile(sorted, 0)).toBe(1);
    expect(percentile(sorted, 50)).toBe(3);
    expect(percentile(sorted, 100)).toBe(5);
    expect(percentile(sorted, 90)).toBeCloseTo(4.6);
    expect(percentile([], 50)).toBeNaN();
  });
});

describe("computeFpsStats", () => {
  it("computes a steady 4 ms run as 250 fps everywhere", () => {
    const stats = computeFpsStats(new Array(1000).fill(4));
    expect(stats).toEqual({
      frames: 1000,
      durationS: 4,
      avgFps: 250,
      p1Low: 250,
      p01Low: 250,
      frametimeP50: 4,
      frametimeP95: 4,
      frametimeP99: 4,
    });
  });

  it("uses frames / duration for the average, not the mean of per-frame FPS", () => {
    // 1 frame of 100 ms + 9 frames of 10 ms = 10 frames in 190 ms.
    const stats = computeFpsStats([100, ...new Array(9).fill(10)]);
    expect(stats.avgFps).toBeCloseTo(10 / 0.19, 6);
  });

  it("derives the lows from the slowest frames", () => {
    // 990 fast frames + 10 slow ones (1 %).
    const ft = [...new Array(990).fill(4), ...new Array(10).fill(20)];
    const stats = computeFpsStats(ft);
    expect(stats.frametimeP50).toBe(4);
    expect(stats.p01Low).toBeCloseTo(50);
    expect(stats.p1Low).toBeLessThan(250);
    expect(stats.p1Low).toBeGreaterThanOrEqual(50);
  });

  it("returns zeros for no frames", () => {
    expect(computeFpsStats([]).avgFps).toBe(0);
    expect(computeFpsStats([]).frames).toBe(0);
  });

  it("gives plausible numbers for the fixture", () => {
    const frames = parsePresentMonCsv(
      readFileSync(
        new URL(
          "../../fixtures/presentmon-sample-v1.synthetic.csv",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const stats = computeFpsStats(frames.map((f) => f.frametimeMs));
    expect(stats.avgFps).toBeGreaterThan(200);
    expect(stats.avgFps).toBeLessThan(350);
    expect(stats.p1Low).toBeLessThan(stats.avgFps);
    expect(stats.p01Low).toBeLessThanOrEqual(stats.p1Low);
  });
});

describe("fpsHistogram", () => {
  it("counts frames per FPS bin", () => {
    expect(fpsHistogram([4, 4, 5, 10], 50)).toEqual([
      { fps: 100, count: 1 },
      { fps: 200, count: 1 },
      { fps: 250, count: 2 },
    ]);
  });
});

describe("dominantSwapChain", () => {
  it("keeps only the swap chain with the most frames", () => {
    const f = (swapChain: string) => ({
      tMs: 0,
      frametimeMs: 1,
      swapChain,
      process: "g",
    });
    const frames = [
      f("overlay"),
      f("game"),
      f("game"),
      f("overlay"),
      f("game"),
    ];
    expect(dominantSwapChain(frames).every((x) => x.swapChain === "game")).toBe(
      true,
    );
    expect(dominantSwapChain(frames)).toHaveLength(3);
  });
});
