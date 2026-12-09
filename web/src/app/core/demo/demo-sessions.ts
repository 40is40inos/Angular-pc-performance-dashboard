import type { SessionDetail } from "@pc-dash/shared";
import {
  computeFpsStats,
  dominantSwapChain,
  parsePresentMonCsv,
} from "@pc-dash/shared";

export interface DemoCapture {
  csv: string | null;
  tag: string;
}

const GAP_MS = 30 * 60 * 1000;

/**
 * Turns PresentMon CSV captures into sessions, the same way the agent does: dominant swap chain,
 * stats from its frame times. Sessions end before `now`, 30 min apart, newest first.
 */
export function demoSessions(
  captures: readonly DemoCapture[],
  now: number,
): SessionDetail[] {
  const sessions: SessionDetail[] = [];
  for (const { csv, tag } of captures) {
    const frames = dominantSwapChain(csv ? parsePresentMonCsv(csv) : []);
    if (frames.length === 0) continue; // missing or unparsable capture
    const stats = computeFpsStats(frames.map((f) => f.frametimeMs));
    sessions.push({
      id: 0,
      process: frames[0].process,
      startedAt: 0,
      endedAt: Math.round(stats.durationS * 1000),
      frames: stats.frames,
      avgFps: stats.avgFps,
      p1Low: stats.p1Low,
      p01Low: stats.p01Low,
      frametimeP50: stats.frametimeP50,
      frametimeP95: stats.frametimeP95,
      frametimeP99: stats.frametimeP99,
      tag,
      notes: "",
      frameTimes: {
        t: frames.map((f) => f.tMs),
        ft: frames.map((f) => f.frametimeMs),
      },
    });
  }
  // Place them on the clock: the last capture is the newest and ends a minute ago.
  let end = now - 60_000;
  for (let i = sessions.length - 1; i >= 0; i--) {
    const s = sessions[i];
    const duration = s.endedAt ?? 0;
    s.id = i + 1;
    s.startedAt = end - duration;
    s.endedAt = end;
    end = s.startedAt - GAP_MS;
  }
  return sessions.reverse();
}
