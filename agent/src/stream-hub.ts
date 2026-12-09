import type { StreamEvent } from "@pc-dash/shared";

/** The part of `http.ServerResponse` the hub needs; lets tests pass a fake. */
export interface SseClient {
  write(chunk: string): boolean;
  end(): void;
}

/** The web app treats ~2 missed heartbeats as a dead stream. */
export const HEARTBEAT_MS = 5000;

/** Fan-out of Server-Sent Events to every connected browser tab. */
export class StreamHub {
  private readonly clients = new Set<SseClient>();
  private readonly heartbeat: NodeJS.Timeout;

  constructor(heartbeatMs = HEARTBEAT_MS) {
    // A named event (not an SSE comment) so the browser can see it and detect a silent, dead stream.
    this.heartbeat = setInterval(
      () => this.writeAll("event: ping\ndata: \n\n"),
      heartbeatMs,
    );
    this.heartbeat.unref();
  }

  get size(): number {
    return this.clients.size;
  }

  /** Registers a client and sends it the current state, so it doesn't wait for the next poll. */
  add(client: SseClient, ...initial: StreamEvent[]): void {
    this.clients.add(client);
    client.write("retry: 2000\n\n");
    for (const event of initial) client.write(format(event));
  }

  remove(client: SseClient): void {
    this.clients.delete(client);
  }

  broadcast(event: StreamEvent): void {
    this.writeAll(format(event));
  }

  close(): void {
    clearInterval(this.heartbeat);
    for (const client of this.clients) client.end();
    this.clients.clear();
  }

  private writeAll(chunk: string): void {
    for (const client of this.clients) client.write(chunk);
  }
}

const format = (event: StreamEvent) => `data: ${JSON.stringify(event)}\n\n`;
