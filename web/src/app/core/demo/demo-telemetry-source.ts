import { inject, Injectable } from "@angular/core";
import { map, type Observable, startWith, switchMap, timer } from "rxjs";
import { TelemetrySource } from "../telemetry/telemetry-source";
import type { SourceEvent } from "../telemetry/telemetry.reducer";
import { demoReadings } from "./demo-data";
import { DemoData } from "./demo-data.service";

/** Replays the LHM fixture once per second, no agent needed. */
@Injectable()
export class DemoTelemetrySource extends TelemetrySource {
  private readonly data = inject(DemoData);

  connect(intervalMs = 1000): Observable<SourceEvent> {
    return this.data.baseReadings$.pipe(
      switchMap((base) =>
        timer(0, intervalMs).pipe(
          map((): SourceEvent => {
            const ts = Date.now();
            return {
              type: "snapshot",
              status: "live",
              ts,
              readings: demoReadings(base, ts),
            };
          }),
        ),
      ),
      startWith<SourceEvent>({ type: "connection", state: "open" }),
    );
  }
}
