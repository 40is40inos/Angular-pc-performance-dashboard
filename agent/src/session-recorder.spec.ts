import { readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { FpsEvent, RecorderStatus } from "@pc-dash/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDatabase } from "./db";
import {
  type ChildLike,
  ELEVATION_MESSAGE,
  RecorderError,
  SessionRecorder,
} from "./session-recorder";
import { SessionStore } from "./session-store";

const csv = readFileSync(
  new URL("../../fixtures/presentmon-sample-v2.synthetic.csv", import.meta.url),
  "utf8",
);

class FakeChild extends EventEmitter implements ChildLike {
  stdout = new PassThrough();
  stderr = new PassThrough();
  killed = false;
  kill() {
    this.killed = true;
    return true;
  }
}

let child: FakeChild;
let spawnArgs: string[];
let statuses: RecorderStatus[];
let fps: FpsEvent[];
let store: SessionStore;

const makeRecorder = (exists = true) =>
  new SessionRecorder({
    presentmonPath: "C:/tools/PresentMon.exe",
    store,
    spawn: (_cmd, args) => {
      spawnArgs = args;
      return child;
    },
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    onStatus: (s) => statuses.push(s),
    onFps: (e) => fps.push(e),
    exists: () => exists,
  });

/** Lets stream 'data' handlers run. */
const drain = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  child = new FakeChild();
  statuses = [];
  fps = [];
  store = new SessionStore(openDatabase(":memory:"));
});
afterEach(() => vi.useRealTimers());

describe("SessionRecorder", () => {
  it("records frames, emits live FPS and stores stats on stop", async () => {
    const recorder = makeRecorder();
    const session = recorder.start("cs2.exe");
    expect(spawnArgs).toEqual(
      expect.arrayContaining(["--process_name", "cs2.exe", "--output_stdout"]),
    );
    expect(recorder.current().state).toBe("recording");

    child.stdout.write(csv.slice(0, 50_000));
    await drain();
    vi.advanceTimersByTime(1000);
    expect(fps).toHaveLength(1);
    expect(fps[0].fps).toBeGreaterThan(100);

    child.stdout.write(csv.slice(50_000));
    await drain();
    const finished = recorder.stop();

    expect(child.killed).toBe(true);
    expect(finished?.avgFps).toBeGreaterThan(200);
    expect(finished?.p1Low).toBeLessThan(finished?.avgFps ?? 0);
    expect(recorder.current()).toMatchObject({ state: "idle", error: null });
    const detail = store.get(session.id);
    expect(detail?.frameTimes.ft.length).toBe(finished?.frames);
    expect(store.list()).toHaveLength(1);
  });

  it("rejects bad process names, double starts and stop without start", () => {
    const recorder = makeRecorder();
    expect(() => recorder.start("cs2.exe & del *")).toThrow(RecorderError);
    expect(() => recorder.stop()).toThrow(/No session/);
    recorder.start("cs2.exe");
    expect(() => recorder.start("cs2.exe")).toThrow(/already recording/);
  });

  it("reports a missing PresentMon without spawning", () => {
    const recorder = makeRecorder(false);
    expect(() => recorder.start("cs2.exe")).toThrow(/not found/);
    expect(recorder.current().state).toBe("error");
    expect(store.list()).toHaveLength(0);
  });

  it("explains access denied and drops the empty session", async () => {
    const recorder = makeRecorder();
    recorder.start("cs2.exe");
    child.stderr.write(
      "error: failed to start trace session (access denied).\n",
    );
    await drain();
    child.emit("exit", 1);
    expect(recorder.current()).toMatchObject({
      state: "error",
      error: ELEVATION_MESSAGE,
    });
    expect(store.list()).toHaveLength(0);
  });

  it("finishes normally when the game exits", async () => {
    const recorder = makeRecorder();
    recorder.start("cs2.exe");
    child.stdout.write(csv);
    await drain();
    child.emit("exit", 0);
    expect(recorder.current().state).toBe("idle");
    expect(store.list()[0].avgFps).toBeGreaterThan(200);
  });

  it("survives a spawn error", () => {
    const recorder = makeRecorder();
    recorder.start("cs2.exe");
    child.emit(
      "error",
      Object.assign(new Error("spawn EPERM"), { code: "EPERM" }),
    );
    expect(recorder.current()).toMatchObject({
      state: "error",
      error: ELEVATION_MESSAGE,
    });
  });

  it("keeps only the busiest swap chain", async () => {
    const recorder = makeRecorder();
    recorder.start("game.exe");
    const header = "Application,ProcessID,SwapChainAddress,MsBetweenPresents\n";
    const rows = Array.from({ length: 30 }, (_, i) =>
      i % 3 === 0 ? "g,1,0xOVERLAY,33\n" : "g,1,0xGAME,4\n",
    );
    child.stdout.write(header + rows.join(""));
    await drain();
    const finished = recorder.stop();
    expect(finished?.frames).toBe(20);
    expect(finished?.avgFps).toBeCloseTo(250);
  });
});
