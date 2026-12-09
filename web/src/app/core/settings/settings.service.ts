import { HttpClient, httpResource } from "@angular/common/http";
import { computed, inject, Injectable } from "@angular/core";
import { DEFAULT_SETTINGS, type Settings } from "@pc-dash/shared";
import { firstValueFrom } from "rxjs";
import { TelemetryService } from "../telemetry/telemetry.service";

/** App-wide settings, loaded from the agent and saved back to it. */
@Injectable({ providedIn: "root" })
export class SettingsService {
  private readonly http = inject(HttpClient);
  private readonly telemetry = inject(TelemetryService);

  /**
   * No request while the agent is unreachable; when the stream comes back the request changes
   * from `undefined` to the URL, so the settings load again without an effect.
   */
  private readonly resource = httpResource<Settings>(() =>
    this.telemetry.connection() === "down" ? undefined : "/api/settings",
  );

  /** Saved settings, or the defaults until they load. */
  readonly settings = computed(() =>
    this.resource.hasValue() ? this.resource.value() : DEFAULT_SETTINGS,
  );
  readonly loaded = computed(() => this.resource.hasValue());

  async save(settings: Settings): Promise<Settings> {
    const saved = await firstValueFrom(
      this.http.put<Settings>("/api/settings", settings),
    );
    this.resource.set(saved);
    return saved;
  }
}
