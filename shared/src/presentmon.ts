/** One presented frame from PresentMon. */
export interface Frame {
  /** Milliseconds since the first frame of this swap chain (running sum of its frame times). */
  tMs: number;
  frametimeMs: number;
  swapChain: string;
  process: string;
}

/** A game executable name the recorder accepts, e.g. `cs2.exe`. Shared by the agent and the start form. */
export const PROCESS_NAME = /^[\w .()-]{1,64}\.exe$/i;

/** Frame time column by PresentMon version: early 2.x, then 1.x and current 2.x. */
const FRAMETIME_COLUMNS = ["FrameTime", "MsBetweenPresents"];

/**
 * Streaming parser for PresentMon CSV on stdout. Columns are located from the header, so v1 and
 * v2 layouts both work. Time is the running sum of frame times, which needs no assumption about
 * the time column's unit or name (`TimeInSeconds`, `CPUStartTime`, `CPUStartQPC`, ...).
 */
export class PresentMonParser {
  private buffer = "";
  private columns: {
    frametime: number;
    swapChain: number;
    app: number;
  } | null = null;
  /** Running time per swap chain, so an overlay's frames don't stretch the game's timeline. */
  private readonly tMs = new Map<string, number>();

  push(chunk: string): Frame[] {
    this.buffer += chunk;
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() ?? "";
    return this.parseLines(lines);
  }

  /** Flushes a last line without a trailing newline. */
  end(): Frame[] {
    const rest = this.buffer;
    this.buffer = "";
    return this.parseLines([rest]);
  }

  private parseLines(lines: string[]): Frame[] {
    const frames: Frame[] = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      const cells = line.split(",");
      if (!this.columns) {
        this.readHeader(cells);
        continue;
      }
      const { frametime, swapChain, app } = this.columns;
      if (cells.length <= frametime) continue;
      const ft = Number(cells[frametime]);
      if (!Number.isFinite(ft) || ft <= 0) continue; // "NA", junk, or a bogus first frame
      const chain = cells[swapChain] ?? "";
      const t = (this.tMs.get(chain) ?? 0) + ft;
      this.tMs.set(chain, t);
      frames.push({
        tMs: t,
        frametimeMs: ft,
        swapChain: chain,
        process: cells[app] ?? "",
      });
    }
    return frames;
  }

  private readHeader(cells: string[]): void {
    if (!cells.includes("Application")) return; // status text before the header
    const frametime = FRAMETIME_COLUMNS.map((c) => cells.indexOf(c)).find(
      (i) => i >= 0,
    );
    if (frametime === undefined) return;
    this.columns = {
      frametime,
      swapChain: cells.indexOf("SwapChainAddress"),
      app: cells.indexOf("Application"),
    };
  }
}

export function parsePresentMonCsv(csv: string): Frame[] {
  const parser = new PresentMonParser();
  return [...parser.push(csv), ...parser.end()];
}
