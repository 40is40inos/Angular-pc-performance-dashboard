/** API contract shared by agent and web. */

export type SensorType =
  | "temperature"
  | "clock"
  | "load"
  | "power"
  | "voltage"
  | "fan"
  | "data"
  /** LHM types the dashboard does not chart (control %, current, throughput, ...). */
  | "other";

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
export type AgentStatus = "live" | "stale";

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
export type StreamEvent = SnapshotEvent | FpsEvent | SessionStateEvent;

export interface SnapshotEvent {
  type: "snapshot";
  status: AgentStatus;
  ts: number;
  readings: SensorReading[];
}

/** Sensor metadata the agent has stored history for. */
export type StoredSensor = Pick<
  SensorReading,
  "id" | "hardware" | "name" | "type" | "unit"
>;

export interface HistorySeries extends StoredSensor {
  /** `[bucketStartMs, average]`, oldest first. */
  points: [number, number][];
}

/** `GET /api/history?sensors=a,b&from=&to=&step=` */
export interface HistoryResponse {
  from: number;
  to: number;
  /** Bucket size actually used; may be larger than requested to cap the point count. */
  stepMs: number;
  series: HistorySeries[];
}

export interface FpsSession {
  id: number;
  /** Executable name, e.g. `cs2.exe`. */
  process: string;
  startedAt: number;
  /** null while recording. */
  endedAt: number | null;
  frames: number;
  avgFps: number | null;
  p1Low: number | null;
  p01Low: number | null;
  frametimeP50: number | null;
  frametimeP95: number | null;
  frametimeP99: number | null;
  tag: string;
  notes: string;
}

export interface SessionDetail extends FpsSession {
  /** Column arrays (compact JSON): ms since `startedAt` and frame time in ms. */
  frameTimes: { t: number[]; ft: number[] };
}

export type RecorderState = "idle" | "recording" | "error";

/** `GET /api/sessions/current` and the `session` SSE event. */
export interface RecorderStatus {
  state: RecorderState;
  session: FpsSession | null;
  /** Why the last start or recording failed, e.g. missing rights. */
  error: string | null;
}

export interface SessionStateEvent extends RecorderStatus {
  type: "session";
}

/** Sent once per second while recording. */
export interface FpsEvent {
  type: "fps";
  sessionId: number;
  ts: number;
  /** Frames presented in the last second. */
  fps: number;
  /** Worst frame time in the last second. */
  maxFrametimeMs: number;
}

export interface StartSessionRequest {
  process: string;
}

export interface UpdateSessionRequest {
  tag?: string;
  notes?: string;
}
