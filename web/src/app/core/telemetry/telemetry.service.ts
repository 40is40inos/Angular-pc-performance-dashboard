import { computed, inject, Injectable } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { scan } from "rxjs";
import { resolveKpis } from "./kpis";
import { TelemetrySource } from "./telemetry-source";
import {
  connectionOf,
  initialTelemetryState,
  telemetryReducer,
} from "./telemetry.reducer";

/**
 * Live telemetry as signals. The stream is folded into one state signal with a pure reducer;
 * everything the UI reads is a `computed` view of it.
 */
@Injectable({ providedIn: "root" })
export class TelemetryService {
  private readonly state = toSignal(
    inject(TelemetrySource)
      .connect()
      .pipe(scan(telemetryReducer, initialTelemetryState)),
    { initialValue: initialTelemetryState },
  );

  readonly readings = computed(() => this.state().readings);
  readonly history = computed(() => this.state().history);
  readonly connection = computed(() => connectionOf(this.state()));
  readonly lastUpdate = computed(() => this.state().lastTs);
  readonly recorder = computed(() => this.state().recorder);
  readonly liveFps = computed(() => this.state().fps);
  readonly kpis = computed(() => resolveKpis([...this.readings().values()]));
}
