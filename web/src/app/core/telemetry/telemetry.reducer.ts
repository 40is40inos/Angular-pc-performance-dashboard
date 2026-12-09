import type {
  AgentStatus,
  FpsEvent,
  RecorderStatus,
  SensorReading,
  StreamEvent,
} from "@pc-dash/shared";

/** `down`: no stream from the agent. `stale`: agent is up but LHM is not. */
export type ConnectionState = "live" | "stale" | "down";

/** Emitted by a TelemetrySource next to the agent's own events. */
export interface ConnectionEvent {
  type: "connection";
  state: "open" | "down";
}

export type SourceEvent = StreamEvent | ConnectionEvent;

export interface HistoryPoint {
  ts: number;
  values: ReadonlyMap<string, number | null>;
}

export interface TelemetryState {
  streamOpen: boolean;
  status: AgentStatus | null;
  readings: ReadonlyMap<string, SensorReading>;
  /** Rolling window of the last HISTORY_WINDOW_MS, oldest first. */
  history: readonly HistoryPoint[];
  /** Timestamp of the newest data from LHM. */
  lastTs: number | null;
  /** PresentMon recorder state, as last reported by the agent. */
  recorder: RecorderStatus | null;
  /** Latest live FPS sample; null when not recording. */
  fps: FpsEvent | null;
}

export const HISTORY_WINDOW_MS = 5 * 60_000;

export const initialTelemetryState: TelemetryState = {
  streamOpen: false,
  status: null,
  readings: new Map(),
  history: [],
  lastTs: null,
  recorder: null,
  fps: null,
};

export function connectionOf(state: TelemetryState): ConnectionState {
  if (!state.streamOpen || state.status === null) return "down";
  return state.status;
}

/** Pure reducer: every change returns new objects, so signals built on it notify correctly. */
export function telemetryReducer(
  state: TelemetryState,
  event: SourceEvent,
): TelemetryState {
  switch (event.type) {
    case "connection":
      return { ...state, streamOpen: event.state === "open" };
    case "session":
      return {
        ...state,
        recorder: {
          state: event.state,
          session: event.session,
          error: event.error,
        },
        fps: event.state === "recording" ? state.fps : null,
      };
    case "fps":
      return { ...state, fps: event };
    case "snapshot": {
      const readings = new Map(event.readings.map((r) => [r.id, r]));
      // A stale snapshot repeats the last readings; only fresh data goes into the history.
      const newestTs = Math.max(0, ...event.readings.map((r) => r.ts));
      const isNew = event.status === "live" && newestTs > (state.lastTs ?? -1);
      const history = isNew
        ? [
            ...state.history.filter(
              (p) => p.ts >= newestTs - HISTORY_WINDOW_MS,
            ),
            {
              ts: newestTs,
              values: new Map(event.readings.map((r) => [r.id, r.value])),
            },
          ]
        : state.history;
      return {
        ...state,
        streamOpen: true,
        status: event.status,
        readings,
        history,
        lastTs: isNew ? newestTs : state.lastTs,
      };
    }
  }
}
