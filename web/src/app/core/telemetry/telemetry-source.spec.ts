import type { SourceEvent } from "./telemetry.reducer";
import { SILENCE_MS, SseTelemetrySource } from "./telemetry-source";

/** Minimal stand-in for the browser's EventSource. */
class FakeEventSource {
  static readonly CLOSED = 2;
  static instances: FakeEventSource[] = [];
  readyState = 1;
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  private readonly listeners = new Map<string, () => void>();
  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, fn: () => void) {
    this.listeners.set(type, fn);
  }
  emit(type: string) {
    this.listeners.get(type)?.();
  }
  close() {
    this.closed = true;
  }
}

describe("SseTelemetrySource", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeEventSource.instances = [];
    vi.stubGlobal("EventSource", FakeEventSource);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("emits open, snapshots, and ignores malformed data", () => {
    const events: SourceEvent[] = [];
    const sub = new SseTelemetrySource()
      .connect()
      .subscribe((e) => events.push(e));
    const es = FakeEventSource.instances[0];
    es.onopen?.();
    es.onmessage?.({ data: "{not json" });
    es.onmessage?.({
      data: JSON.stringify({
        type: "snapshot",
        status: "live",
        ts: 1,
        readings: [],
      }),
    });
    expect(events.map((e) => e.type)).toEqual(["connection", "snapshot"]);
    sub.unsubscribe();
    expect(es.closed).toBe(true);
  });

  it("goes down after a silent stream and reconnects with a new EventSource", () => {
    const events: SourceEvent[] = [];
    const sub = new SseTelemetrySource()
      .connect()
      .subscribe((e) => events.push(e));
    const first = FakeEventSource.instances[0];
    first.onopen?.();

    vi.advanceTimersByTime(SILENCE_MS - 1000);
    first.emit("ping"); // heartbeat keeps it alive
    vi.advanceTimersByTime(SILENCE_MS - 1000);
    expect(events.at(-1)).toEqual({ type: "connection", state: "open" });

    vi.advanceTimersByTime(1000);
    expect(events.at(-1)).toEqual({ type: "connection", state: "down" });
    expect(first.closed).toBe(true);

    vi.advanceTimersByTime(1000); // first retry delay
    expect(FakeEventSource.instances).toHaveLength(2);
    sub.unsubscribe();
  });

  it("reconnects itself when the browser gives up (readyState CLOSED)", () => {
    const sub = new SseTelemetrySource().connect().subscribe();
    const first = FakeEventSource.instances[0];
    first.readyState = FakeEventSource.CLOSED;
    first.onerror?.();
    vi.advanceTimersByTime(1000);
    expect(FakeEventSource.instances).toHaveLength(2);
    sub.unsubscribe();
  });
});
