import { Injectable } from "@angular/core";
import { Observable, retry, timer } from "rxjs";
import type { SourceEvent } from "./telemetry.reducer";

/**
 * Where live telemetry comes from. An abstract class doubles as the DI token, so the app can
 * swap the real agent stream for the demo replay in one provider (see app.config.ts).
 */
export abstract class TelemetrySource {
  abstract connect(): Observable<SourceEvent>;
}

const MAX_RETRY_MS = 30_000;
/** The agent pings every 5 s; this much silence means the stream is dead even if still "open". */
export const SILENCE_MS = 12_000;

/** Agent stream over Server-Sent Events. The RxJS boundary: callers turn it into signals. */
@Injectable()
export class SseTelemetrySource extends TelemetrySource {
  connect(url = "/api/stream"): Observable<SourceEvent> {
    return new Observable<SourceEvent>((subscriber) => {
      const source = new EventSource(url);
      let watchdog: ReturnType<typeof setTimeout> | undefined;
      const fail = (reason: string) => {
        subscriber.next({ type: "connection", state: "down" });
        subscriber.error(new Error(reason));
      };
      // A proxy can keep the browser's connection open after the agent dies; silence catches that.
      const arm = () => {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => fail("stream silent"), SILENCE_MS);
      };
      source.onopen = () => {
        arm();
        subscriber.next({ type: "connection", state: "open" });
      };
      source.addEventListener("ping", arm);
      source.onmessage = (message: MessageEvent<string>) => {
        arm();
        try {
          const event = JSON.parse(message.data) as SourceEvent;
          if (["snapshot", "fps", "session"].includes(event.type))
            subscriber.next(event);
        } catch {
          // Ignore a malformed event rather than killing the stream.
        }
      };
      source.onerror = () => {
        // EventSource retries by itself, except after a non-200 answer (e.g. the dev proxy's 504).
        if (source.readyState === EventSource.CLOSED) fail("stream closed");
        else subscriber.next({ type: "connection", state: "down" });
      };
      // Teardown: runs on unsubscribe and before every retry, so no EventSource or timer leaks.
      return () => {
        clearTimeout(watchdog);
        source.close();
      };
    }).pipe(
      retry({
        delay: (_err, attempt) =>
          timer(Math.min(1000 * 2 ** (attempt - 1), MAX_RETRY_MS)),
        resetOnSuccess: true,
      }),
    );
  }
}
