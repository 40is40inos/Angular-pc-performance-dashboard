import type { SensorReading, SensorType } from './types';

/** One node of LibreHardwareMonitor's `/data.json` tree. Newer LHM versions add `SensorId`, `Type`, `HardwareId`. */
export interface LhmNode {
  id?: number;
  Text?: string;
  Min?: string | number;
  Value?: string | number;
  Max?: string | number;
  ImageURL?: string;
  SensorId?: string;
  Type?: string;
  HardwareId?: string;
  Children?: (LhmNode | null)[];
}

export interface ParsedValue {
  value: number | null;
  unit: string;
}

const NUMBER_AND_UNIT = /^\s*(-?[\d.,]*\d[\d.,]*)\s*(.*?)\s*$/;

/**
 * Parses an LHM value string for any locale: "45,0 °C", "45.0 °C", "1.248,5 MHz", "1,248.5 MHz".
 * When both separators appear, the last one is the decimal separator.
 */
export function parseLhmValue(raw: string | number | undefined): ParsedValue {
  if (typeof raw === 'number') return { value: Number.isFinite(raw) ? raw : null, unit: '' };
  const text = raw ?? '';
  const match = NUMBER_AND_UNIT.exec(text);
  if (!match) {
    // "-", "- RPM", "" or junk: no value, keep a trailing unit if there is one.
    const unit = /^\s*-\s+(\S.*?)\s*$/.exec(text)?.[1] ?? '';
    return { value: null, unit };
  }
  const [, num = '', unit = ''] = match;
  const lastComma = num.lastIndexOf(',');
  const lastDot = num.lastIndexOf('.');
  const decimal = lastComma > lastDot ? ',' : '.';
  const thousands = decimal === ',' ? '.' : ',';
  const normalized = num.split(thousands).join('').replace(decimal, '.');
  const value = Number(normalized);
  return { value: Number.isFinite(value) ? value : null, unit };
}

const LHM_TYPES: Record<string, SensorType> = {
  temperature: 'temperature',
  clock: 'clock',
  load: 'load',
  power: 'power',
  voltage: 'voltage',
  fan: 'fan',
  data: 'data',
  smalldata: 'data',
};

/** Group node names used by LHM, for trees without a `Type` field. */
const GROUP_TYPES: Record<string, SensorType> = {
  temperatures: 'temperature',
  clocks: 'clock',
  load: 'load',
  powers: 'power',
  voltages: 'voltage',
  fans: 'fan',
  data: 'data',
  smalldata: 'data',
};

/** Unit to show when LHM gives none (missing value "-"). */
const DEFAULT_UNITS: Partial<Record<SensorType, string>> = {
  temperature: '°C',
  clock: 'MHz',
  load: '%',
  power: 'W',
  voltage: 'V',
  fan: 'RPM',
};

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const isSensor = (node: LhmNode) =>
  !node.Children?.length && (node.SensorId !== undefined || (node.Value !== undefined && node.Value !== ''));

/**
 * Flattens the LHM tree into readings. A sensor is a leaf whose parent is a group ("Temperatures")
 * and whose grandparent is the hardware it belongs to. Malformed nodes are skipped, never thrown on.
 */
export function flattenLhm(root: LhmNode, ts: number): SensorReading[] {
  const readings: SensorReading[] = [];
  const seen = new Set<string>();

  const walk = (node: LhmNode, parents: LhmNode[]) => {
    if (!node || typeof node !== 'object') return;
    const group = parents.at(-1);
    const hardware = parents.at(-2);
    if (group && hardware && isSensor(node)) {
      const name = node.Text ?? '';
      const hardwareName = hardware.Text ?? '';
      const parsed = parseLhmValue(node.Value);
      const baseId = node.SensorId ?? `/${slug(hardwareName)}/${slug(group.Text ?? '')}/${slug(name)}`;
      let id = baseId;
      for (let n = 2; seen.has(id); n++) id = `${baseId}-${n}`;
      seen.add(id);
      const type =
        (node.Type ? LHM_TYPES[node.Type.toLowerCase()] : GROUP_TYPES[(group.Text ?? '').toLowerCase()]) ?? 'other';
      readings.push({
        id,
        hardware: hardwareName,
        name,
        type,
        unit: parsed.unit || parseLhmValue(node.Max).unit || (DEFAULT_UNITS[type] ?? ''),
        value: parsed.value,
        min: parseLhmValue(node.Min).value,
        max: parseLhmValue(node.Max).value,
        ts,
      });
      return;
    }
    for (const child of node.Children ?? []) if (child) walk(child, [...parents, node]);
  };

  walk(root, []);
  return readings;
}
