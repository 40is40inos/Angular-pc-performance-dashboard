import {
  computeFpsStats,
  type FpsEvent,
  type FpsSession,
  type Frame,
  PresentMonParser,
  type RecorderStatus,
} from "@pc-dash/shared";
import { existsSync } from "node:fs";
import type { Readable } from "node:stream";
import type { FastifyBaseLogger } from "fastify";
import type { SessionStore } from "./session-store";

/** The part of `ChildProcess` the recorder uses; tests pass a fake. */
export interface ChildLike {
  stdout: Readable | null;
  stderr: Readable | null;
  on(event: "exit", fn: (code: number | null) => void): unknown;
  on(event: "error", fn: (err: NodeJS.ErrnoException) => void): unknown;
  kill(): boolean;
}

export type SpawnFn = (command: string, args: string[]) => ChildLike;

export interface RecorderOptions {
  presentmonPath: string;
  store: SessionStore;
  spawn: SpawnFn;
  log: Pick<FastifyBaseLogger, "info" | "warn" | "error">;
  onStatus: (status: RecorderStatus) => void;
  onFps: (event: FpsEvent) => void;
  now?: () => number;
  exists?: (path: string) => boolean;
  tickMs?: number;
}

/** Thrown for requests the recorder can't honour; `status` is the HTTP code. */
export class RecorderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export const ELEVATION_MESSAGE =
  "PresentMon needs admin rights or membership in the Performance Log Users group " +
  "(add your user, then sign out and back in).";

const ACCESS_DENIED =
  /access.?denied|elevat|administrator|performance log users/i;
export const PROCESS_NAME = /^[\w .()-]{1,64}\.exe$/i;

/**
 * Runs one PresentMon capture at a time: spawns it, parses stdout as it streams, stores frames
 * once per second, emits live FPS, and computes the stats when the capture ends.
 * It never throws from a child-process event; failures become an `error` status.
 */
export class SessionRecorder {
  private status: RecorderStatus = {
    state: "idle",
    session: null,
    error: null,
  };
  private child: ChildLike | null = null;
  private pending: Frame[] = [];
  private swapChains = new Map<string, number>();
  private tick: NodeJS.Timeout | undefined;
  private stderr = "";
  private stopping = false;
  private readonly now: () => number;

  constructor(private readonly options: RecorderOptions) {
    this.now = options.now ?? Date.now;
  }

  current(): RecorderStatus {
    return this.status;
  }

  start(process: string): FpsSession {
    if (!PROCESS_NAME.test(process))
      throw new RecorderError(
        "Process must be an .exe name, e.g. cs2.exe",
        400,
      );
    if (this.child)
      throw new RecorderError("A session is already recording", 409);
    const exists = this.options.exists ?? existsSync;
    if (!exists(this.options.presentmonPath)) {
      const error = `PresentMon not found at ${this.options.presentmonPath}. Download it to tools/ or set PRESENTMON_PATH.`;
      this.setStatus({ state: "error", session: null, error });
      throw new RecorderError(error, 503);
    }

    const session = this.options.store.create(process, this.now());
    const parser = new PresentMonParser();
    this.pending = [];
    this.swapChains = new Map();
    this.stderr = "";
    this.stopping = false;

    // No shell: the process name is passed as one argument, never interpreted.
    const child = this.options.spawn(this.options.presentmonPath, [
      "--process_name",
      process,
      "--output_stdout",
      "--session_name",
      "pcdash",
      "--stop_existing_session",
      "--terminate_on_proc_exit",
      "--no_console_stats",
    ]);
    this.child = child;
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) =>
      this.pending.push(...parser.push(chunk)),
    );
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      this.stderr = (this.stderr + chunk).slice(-2000);
    });
    child.on("error", (err) => {
      const denied = err.code === "EPERM" || err.code === "EACCES";
      this.finish(
        denied ? ELEVATION_MESSAGE : `PresentMon failed: ${err.message}`,
        parser,
      );
    });
    child.on("exit", (code) => {
      if (this.stopping) return;
      const denied = ACCESS_DENIED.test(this.stderr);
      this.finish(
        denied
          ? ELEVATION_MESSAGE
          : code
            ? `PresentMon exited with code ${code}: ${this.stderr.trim() || "no output"}`
            : null,
        parser,
      );
    });

    this.tick = setInterval(
      () => this.flush(session.id),
      this.options.tickMs ?? 1000,
    );
    this.options.log.info(
      { process, sessionId: session.id },
      "recording started",
    );
    this.setStatus({ state: "recording", session, error: null });
    return session;
  }

  stop(): FpsSession | null {
    if (!this.child) throw new RecorderError("No session is recording", 409);
    this.stopping = true;
    this.child.kill();
    return this.finish(null, null);
  }

  /** Writes buffered frames and reports the last second's FPS. */
  private flush(sessionId: number): void {
    const frames = this.pending;
    this.pending = [];
    if (frames.length === 0) return;
    try {
      this.options.store.addFrames(sessionId, frames, this.swapChains);
    } catch (err) {
      this.options.log.error({ err }, "failed to store frames");
    }
    this.options.onFps({
      type: "fps",
      sessionId,
      ts: this.now(),
      fps: frames.length / ((this.options.tickMs ?? 1000) / 1000),
      maxFrametimeMs: frames.reduce((m, f) => Math.max(m, f.frametimeMs), 0),
    });
  }

  private finish(
    error: string | null,
    parser: PresentMonParser | null,
  ): FpsSession | null {
    const session = this.status.session;
    if (!this.child || !session) return null;
    clearInterval(this.tick);
    this.child = null;
    if (parser) this.pending.push(...parser.end());
    this.flush(session.id);

    let finished: FpsSession | null = null;
    try {
      const frametimes = this.options.store.keepDominantSwapChain(session.id);
      if (frametimes.length === 0) {
        // Nothing captured (wrong process name, no rights...): don't keep an empty session.
        this.options.store.delete(session.id);
        error ??= `No frames captured for ${session.process}. Is the game running and rendering?`;
      } else {
        finished = this.options.store.finish(
          session.id,
          this.now(),
          computeFpsStats(frametimes),
        );
      }
    } catch (err) {
      this.options.log.error({ err }, "failed to finalise session");
      error ??= "Failed to save the session";
    }
    if (error)
      this.options.log.warn({ error }, "recording ended with an error");
    this.setStatus({
      state: error ? "error" : "idle",
      session: finished,
      error,
    });
    return finished;
  }

  private setStatus(status: RecorderStatus): void {
    this.status = status;
    this.options.onStatus(status);
  }
}
