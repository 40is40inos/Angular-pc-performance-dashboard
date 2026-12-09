import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { flattenLhm, type LhmNode } from "@pc-dash/shared";
import {
  catchError,
  map,
  type Observable,
  startWith,
  switchMap,
  timer,
} from "rxjs";
import { TelemetrySource } from "../telemetry/telemetry-source";
import type { SourceEvent } from "../telemetry/telemetry.reducer";
import { demoReadings } from "./demo-data";

/** Replays the LHM fixture (real capture if present, else the synthetic one) once per second. */
@Injectable()
export class DemoTelemetrySource extends TelemetrySource {
  private readonly http = inject(HttpClient);

  connect(intervalMs = 1000): Observable<SourceEvent> {
    // Relative URLs so the demo also works under a sub-path (GitHub Pages).
    return this.http.get<LhmNode>("demo/lhm-sample.json").pipe(
      catchError(() =>
        this.http.get<LhmNode>("demo/lhm-sample.synthetic.json"),
      ),
      switchMap((tree) => {
        const base = flattenLhm(tree, Date.now());
        return timer(0, intervalMs).pipe(
          map((): SourceEvent => {
            const ts = Date.now();
            return {
              type: "snapshot",
              status: "live",
              ts,
              readings: demoReadings(base, ts),
            };
          }),
        );
      }),
      startWith<SourceEvent>({ type: "connection", state: "open" }),
    );
  }
}
