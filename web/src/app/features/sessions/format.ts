import type { FpsSession } from "@pc-dash/shared";

/** `1m 05s`, or "recording" while the session is open. */
export function formatDuration(
  s: Pick<FpsSession, "startedAt" | "endedAt">,
): string {
  if (s.endedAt === null) return "recording";
  const total = Math.round((s.endedAt - s.startedAt) / 1000);
  const m = Math.floor(total / 60);
  return m ? `${m}m ${String(total % 60).padStart(2, "0")}s` : `${total}s`;
}

/** Rounded number, or an em dash for "no value". */
export const formatStat = (v: number | null, digits = 0): string =>
  v === null ? "—" : v.toFixed(digits);
