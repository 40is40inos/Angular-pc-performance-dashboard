import type { SensorReading, SensorType } from "@pc-dash/shared";

/** Relative swing per sensor type, so demo charts move like a game load would. */
const AMPLITUDE: Record<SensorType, number> = {
  temperature: 0.08,
  clock: 0.05,
  load: 0.3,
  power: 0.2,
  voltage: 0.015,
  fan: 0.1,
  data: 0.02,
  other: 0.05,
};

/** Cheap stable hash, used to give each piece of hardware its own phase. */
const hash = (text: string) =>
  [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Turns one fixture snapshot into a believable reading at time `ts`: a slow wave shared by all
 * sensors of the same hardware (so CPU temp and power rise together) plus a little noise.
 */
export function demoReadings(
  base: readonly SensorReading[],
  ts: number,
  noise = Math.random,
): SensorReading[] {
  return base.map((r) => {
    if (r.value === null) return { ...r, ts };
    const phase = (hash(r.hardware) % 628) / 100;
    const wave =
      Math.sin(ts / 9000 + phase) * 0.7 + Math.sin(ts / 2300 + phase) * 0.3;
    let value =
      r.value * (1 + AMPLITUDE[r.type] * wave + (noise() - 0.5) * 0.01);
    if (r.unit === "%") value = Math.min(100, Math.max(0, value));
    return { ...r, value: Math.round(value * 1000) / 1000, ts };
  });
}
