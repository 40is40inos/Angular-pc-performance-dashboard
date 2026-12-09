import type {
  FpsSession,
  FpsStats,
  Frame,
  SessionDetail,
  UpdateSessionRequest,
} from "@pc-dash/shared";
import type { DatabaseSync, StatementSync } from "node:sqlite";

type Row = Record<string, unknown>;

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const toSession = (r: Row): FpsSession => ({
  id: Number(r["id"]),
  process: String(r["process"]),
  startedAt: Number(r["started_at"]),
  endedAt: num(r["ended_at"]),
  frames: Number(r["frames"]),
  avgFps: num(r["avg_fps"]),
  p1Low: num(r["p1_low"]),
  p01Low: num(r["p01_low"]),
  frametimeP50: num(r["frametime_p50"]),
  frametimeP95: num(r["p95"]),
  frametimeP99: num(r["p99"]),
  tag: String(r["tag"]),
  notes: String(r["notes"]),
});

/** SQLite access for FPS sessions and their frames. */
export class SessionStore {
  private readonly insertFrame: StatementSync;

  constructor(private readonly db: DatabaseSync) {
    this.insertFrame = db.prepare(
      "INSERT INTO frames (session_id, swap_chain, t_ms, frametime_ms) VALUES (?, ?, ?, ?)",
    );
  }

  create(process: string, startedAt: number): FpsSession {
    const row = this.db
      .prepare(
        "INSERT INTO fps_sessions (process, started_at) VALUES (?, ?) RETURNING *",
      )
      .get(process, startedAt) as Row;
    return toSession(row);
  }

  /** `swapChains` maps each swap chain address to a small per-session integer. */
  addFrames(
    sessionId: number,
    frames: readonly Frame[],
    swapChains: Map<string, number>,
  ): void {
    if (frames.length === 0) return;
    this.db.exec("BEGIN");
    try {
      for (const f of frames) {
        let chain = swapChains.get(f.swapChain);
        if (chain === undefined) {
          chain = swapChains.size;
          swapChains.set(f.swapChain, chain);
        }
        this.insertFrame.run(sessionId, chain, f.tMs, f.frametimeMs);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  /** Keeps only the busiest swap chain (drops overlays) and returns its frame times. */
  keepDominantSwapChain(sessionId: number): number[] {
    const top = this.db
      .prepare(
        `SELECT swap_chain FROM frames WHERE session_id = ?
         GROUP BY swap_chain ORDER BY COUNT(*) DESC LIMIT 1`,
      )
      .get(sessionId);
    if (!top) return [];
    this.db
      .prepare("DELETE FROM frames WHERE session_id = ? AND swap_chain != ?")
      .run(sessionId, Number(top["swap_chain"]));
    return this.db
      .prepare(
        "SELECT frametime_ms FROM frames WHERE session_id = ? ORDER BY t_ms",
      )
      .all(sessionId)
      .map((r) => Number(r["frametime_ms"]));
  }

  finish(sessionId: number, endedAt: number, stats: FpsStats): FpsSession {
    const row = this.db
      .prepare(
        `UPDATE fps_sessions SET ended_at = ?, frames = ?, avg_fps = ?, p1_low = ?, p01_low = ?,
           frametime_p50 = ?, p95 = ?, p99 = ? WHERE id = ? RETURNING *`,
      )
      .get(
        endedAt,
        stats.frames,
        stats.avgFps,
        stats.p1Low,
        stats.p01Low,
        stats.frametimeP50,
        stats.frametimeP95,
        stats.frametimeP99,
        sessionId,
      ) as Row;
    return toSession(row);
  }

  delete(sessionId: number): void {
    this.db.prepare("DELETE FROM frames WHERE session_id = ?").run(sessionId);
    this.db.prepare("DELETE FROM fps_sessions WHERE id = ?").run(sessionId);
  }

  list(): FpsSession[] {
    return this.db
      .prepare("SELECT * FROM fps_sessions ORDER BY started_at DESC")
      .all()
      .map(toSession);
  }

  get(id: number): SessionDetail | null {
    const row = this.db
      .prepare("SELECT * FROM fps_sessions WHERE id = ?")
      .get(id);
    if (!row) return null;
    const frames = this.db
      .prepare(
        "SELECT t_ms, frametime_ms FROM frames WHERE session_id = ? ORDER BY t_ms",
      )
      .all(id);
    return {
      ...toSession(row),
      frameTimes: {
        t: frames.map((f) => Number(f["t_ms"])),
        ft: frames.map((f) => Number(f["frametime_ms"])),
      },
    };
  }

  update(id: number, patch: UpdateSessionRequest): FpsSession | null {
    const row = this.db
      .prepare(
        `UPDATE fps_sessions SET tag = COALESCE(?, tag), notes = COALESCE(?, notes)
         WHERE id = ? RETURNING *`,
      )
      .get(patch.tag ?? null, patch.notes ?? null, id);
    return row ? toSession(row) : null;
  }

  /** Sessions left open by a crash or a killed agent: close them so the list stays honest. */
  closeAbandoned(now: number): void {
    this.db
      .prepare("UPDATE fps_sessions SET ended_at = ? WHERE ended_at IS NULL")
      .run(now);
  }
}
