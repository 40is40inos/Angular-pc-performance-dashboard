import type { Frame } from "./presentmon";

export interface FpsStats {
  frames: number;
  durationS: number;
  /** Frames / total duration. */
  avgFps: number;
  /** 1000 / 99th percentile frame time. */
  p1Low: number;
  /** 1000 / 99.9th percentile frame time. */
  p01Low: number;
  frametimeP50: number;
  frametimeP95: number;
  frametimeP99: number;
}

/** Linear interpolation between closest ranks (the "type 7" method used by Excel and NumPy). */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}

/**
 * FPS statistics from frame times in ms. See README "FPS method".
 * The lows use frame-time percentiles: "1% low" is the FPS that 99% of frames beat.
 */
export function computeFpsStats(frametimes: readonly number[]): FpsStats {
  if (frametimes.length === 0) {
    return {
      frames: 0,
      durationS: 0,
      avgFps: 0,
      p1Low: 0,
      p01Low: 0,
      frametimeP50: 0,
      frametimeP95: 0,
      frametimeP99: 0,
    };
  }
  const sorted = [...frametimes].sort((a, b) => a - b);
  const totalMs = sorted.reduce((a, b) => a + b, 0);
  return {
    frames: sorted.length,
    durationS: totalMs / 1000,
    avgFps: (sorted.length * 1000) / totalMs,
    p1Low: 1000 / percentile(sorted, 99),
    p01Low: 1000 / percentile(sorted, 99.9),
    frametimeP50: percentile(sorted, 50),
    frametimeP95: percentile(sorted, 95),
    frametimeP99: percentile(sorted, 99),
  };
}

/** Frame count per FPS bin (`fps` = bin start), lowest bin first. */
export function fpsHistogram(
  frametimes: readonly number[],
  binFps = 10,
): { fps: number; count: number }[] {
  const bins = new Map<number, number>();
  for (const ft of frametimes) {
    const bin = Math.floor(1000 / ft / binFps) * binFps;
    bins.set(bin, (bins.get(bin) ?? 0) + 1);
  }
  return [...bins]
    .sort(([a], [b]) => a - b)
    .map(([fps, count]) => ({ fps, count }));
}

/**
 * Keeps the frames of the busiest swap chain. Overlays (Steam, Discord) can present on their own
 * swap chain inside the game process, which would otherwise mix two frame streams.
 */
export function dominantSwapChain<T extends Pick<Frame, "swapChain">>(
  frames: readonly T[],
): T[] {
  const counts = new Map<string, number>();
  for (const f of frames)
    counts.set(f.swapChain, (counts.get(f.swapChain) ?? 0) + 1);
  const [top] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
  return frames.filter((f) => f.swapChain === top);
}
