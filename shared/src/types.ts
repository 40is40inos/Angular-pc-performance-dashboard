/** API contract shared by agent and web. */

export type SensorType =
  | 'temperature'
  | 'clock'
  | 'load'
  | 'power'
  | 'voltage'
  | 'fan'
  | 'data'
  /** LHM types the dashboard does not chart (control %, current, throughput, ...). */
  | 'other';

export interface SensorReading {
  /** LHM `SensorId` (e.g. `/intelcpu/0/temperature/0`), or a path built from the tree. */
  id: string;
  hardware: string;
  name: string;
  type: SensorType;
  unit: string;
  /** `null` when LHM reports no value (`"-"`), e.g. an unplugged fan header. */
  value: number | null;
  min: number | null;
  max: number | null;
  /** Epoch milliseconds of the poll that produced this reading. */
  ts: number;
}

/** `live`: LHM answered the last poll. `stale`: LHM is unreachable, readings are old. */
export type AgentStatus = 'live' | 'stale';

export interface HealthResponse {
  status: AgentStatus;
  /** Epoch ms of the last successful LHM poll, or null if none yet. */
  lastPollTs: number | null;
  lastError: string | null;
  sensorCount: number;
  uptimeS: number;
}

export interface SensorsResponse {
  status: AgentStatus;
  readings: SensorReading[];
}

/** One SSE `message` event on `/api/stream`. */
export type StreamEvent = SnapshotEvent;

export interface SnapshotEvent {
  type: 'snapshot';
  status: AgentStatus;
  ts: number;
  readings: SensorReading[];
}
