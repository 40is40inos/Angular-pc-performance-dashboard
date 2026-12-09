import type { StreamEvent } from "@pc-dash/shared";

/** The part of `http.ServerResponse` the hub needs; lets tests pass a fake. */
export interface SseClient {
  write(chunk: string): boolean;
  end(): void;
}

/** Fan-out of Server-Sent Events to every connected browser tab. */
export class StreamHub {
  private readonly clients = new Set<SseClient>();
  private readonly heartbeat: NodeJS.Timeout;

  constructor(heartbeatMs = 15_000) {
    // Comment lines keep proxies from closing idle connections.
    this.heartbeat = setInterval(
      () => this.writeAll(": ping\n\n"),
      heartbeatMs,
    );
    this.heartbeat.unref();
  }

  get size(): number {
    return this.clients.size;
  }

  add(client: SseClient, initial?: StreamEvent): void {
    this.clients.add(client);
    client.write("retry: 2000\n\n");
    if (initial) client.write(format(initial));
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
