import { httpResource } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
  signal,
} from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatButtonToggleModule } from "@angular/material/button-toggle";
import { provideNativeDateAdapter } from "@angular/material/core";
import { MatDatepickerModule } from "@angular/material/datepicker";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatProgressBarModule } from "@angular/material/progress-bar";
import { MatSelectModule } from "@angular/material/select";
import { Router } from "@angular/router";
import type { HistoryResponse, StoredSensor } from "@pc-dash/shared";
import { TelemetryService } from "../../core/telemetry/telemetry.service";
import {
  type ChartSeries,
  TimeSeriesChart,
} from "../../shared/ui/time-series-chart";
import { historyToCsv } from "./history-csv";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const PRESETS = { "1h": HOUR, "6h": 6 * HOUR, "24h": DAY, "7d": 7 * DAY };
type Preset = keyof typeof PRESETS;
type Range = Preset | "custom";
const isPreset = (r: string | undefined): r is Preset => !!r && r in PRESETS;

const STEPS = [1, 5, 15, 30, 60, 300, 900, 1800, 3600].map((s) => s * SECOND);
/** Smallest "round" bucket that keeps a series around 800 points. */
export const pickStep = (spanMs: number) =>
  STEPS.find((s) => spanMs / s <= 800) ?? STEPS[STEPS.length - 1];

const TITLES: Record<string, string> = {
  "°C": "Temperatures",
  MHz: "Clocks",
  W: "Power",
  V: "Voltages",
  RPM: "Fans",
  "%": "Load",
};

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * History page. The URL is the state: `?sensors=a,b&range=6h` (or `range=custom&from=&to=`).
 * The router binds query params to the inputs below, so a link or a reload restores the view.
 */
@Component({
  selector: "app-history-page",
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatProgressBarModule,
    MatSelectModule,
    TimeSeriesChart,
  ],
  // Component-level provider: keeps the date adapter in this lazy chunk.
  providers: [provideNativeDateAdapter()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./history-page.html",
  styleUrl: "./history-page.scss",
})
export default class HistoryPage {
  // Query params (withComponentInputBinding).
  readonly sensors = input<string>();
  readonly range = input<string>();
  readonly from = input<string>();
  readonly to = input<string>();

  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly telemetry = inject(TelemetryService);

  protected readonly presets = Object.keys(PRESETS) as Preset[];
  private readonly refreshCount = signal(0);
  private readonly pendingStart = signal<Date | null>(null);

  protected readonly activeRange = computed<Range>(() => {
    const range = this.range();
    if (range === "custom" && this.from() && this.to()) return "custom";
    return isPreset(range) ? range : range === "custom" ? "custom" : "1h";
  });

  /**
   * Selected sensors: from the URL, or by default the CPU package and GPU temps.
   * The custom `equal` matters: the default comes from live KPIs that recompute every second,
   * and an equal-but-new array would otherwise re-trigger the history request each time.
   */
  protected readonly selectedIds = computed(
    () => {
      const fromUrl = this.sensors();
      if (fromUrl !== undefined) return fromUrl.split(",").filter(Boolean);
      return this.telemetry
        .kpis()
        .filter((k) => k.key === "cpuPackageTemp" || k.key === "gpuTemp")
        .flatMap((k) => k.sensorIds.slice(0, 1));
    },
    { equal: sameIds },
  );

  /** Time window. Presets end "now", re-read when the range changes or Refresh is pressed. */
  protected readonly window = computed(() => {
    this.refreshCount();
    const from = Number(this.from());
    const to = Number(this.to());
    if (this.activeRange() === "custom" && from && to) return { from, to };
    const range = this.activeRange();
    const now = Date.now();
    return { from: now - PRESETS[isPreset(range) ? range : "24h"], to: now };
  });

  /** Shown in the date inputs, so a reloaded custom URL displays its dates. */
  protected readonly customStart = computed(() =>
    this.from() ? new Date(Number(this.from())) : null,
  );
  protected readonly customEnd = computed(() =>
    this.to() ? new Date(Number(this.to())) : null,
  );

  protected readonly sensorList = httpResource<StoredSensor[]>(
    () => "/api/history/sensors",
    { defaultValue: [] },
  );

  /** Re-fetches whenever the request computed here changes; `undefined` means "don't fetch". */
  protected readonly history = httpResource<HistoryResponse>(() => {
    const ids = this.selectedIds();
    if (ids.length === 0) return undefined;
    const { from, to } = this.window();
    return {
      url: "/api/history",
      params: { sensors: ids.join(","), from, to, step: pickStep(to - from) },
    };
  });

  protected readonly sensorGroups = computed(() => {
    const groups = new Map<string, StoredSensor[]>();
    for (const s of this.sensorList.value()) {
      groups.set(s.hardware, [...(groups.get(s.hardware) ?? []), s]);
    }
    return [...groups].map(([hardware, sensors]) => ({ hardware, sensors }));
  });

  /** One chart per unit, so °C and MHz never share an axis. */
  protected readonly charts = computed(() => {
    const res = this.history.hasValue() ? this.history.value() : undefined;
    const byUnit = new Map<string, ChartSeries[]>();
    for (const s of res?.series ?? []) {
      byUnit.set(s.unit, [
        ...(byUnit.get(s.unit) ?? []),
        { name: `${s.hardware} · ${s.name}`, data: s.points },
      ]);
    }
    return [...byUnit].map(([unit, series]) => ({
      unit,
      title: TITLES[unit] ?? "Sensors",
      series,
    }));
  });

  protected select(ids: string[]): void {
    void this.navigate({ sensors: ids.join(",") });
  }

  protected setRange(range: Range): void {
    void this.navigate({ range, from: null, to: null });
  }

  protected startChanged(date: Date | null): void {
    this.pendingStart.set(date);
  }

  protected endChanged(date: Date | null): void {
    const start = this.pendingStart();
    if (!start || !date) return;
    const end = Math.min(date.getTime() + DAY - 1, Date.now()); // whole end day, never the future
    void this.navigate({ range: "custom", from: start.getTime(), to: end });
  }

  protected refresh(): void {
    this.refreshCount.update((n) => n + 1);
    this.history.reload();
  }

  protected exportCsv(): void {
    if (!this.history.hasValue()) return;
    const blob = new Blob([historyToCsv(this.history.value())], {
      type: "text/csv",
    });
    const url = URL.createObjectURL(blob);
    const link = this.document.createElement("a");
    link.href = url;
    link.download = `history-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}.csv`;
    link.click();
    // Revoke after the click has been handled; revoking synchronously can cancel the download.
    setTimeout(() => URL.revokeObjectURL(url));
  }

  private navigate(queryParams: Record<string, string | number | null>) {
    return this.router.navigate([], {
      queryParams,
      queryParamsHandling: "merge",
    });
  }
}
