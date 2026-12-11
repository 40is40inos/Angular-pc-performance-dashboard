import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
} from "@angular/core";
import { Title } from "@angular/platform-browser";
import {
  aggregate,
  KPI_DEFINITIONS,
  type Kpi,
  type KpiKey,
  levelOf,
} from "../../core/telemetry/kpis";
import { SettingsService } from "../../core/settings/settings.service";
import { TelemetryService } from "../../core/telemetry/telemetry.service";
import { KpiTile } from "../../shared/ui/kpi-tile";
import {
  type ChartSeries,
  TimeSeriesChart,
} from "../../shared/ui/time-series-chart";

const CHARTS: readonly { title: string; unit: string; keys: KpiKey[] }[] = [
  {
    title: "Temperatures",
    unit: "°C",
    keys: ["cpuPackageTemp", "cpuHottestCore", "gpuTemp", "gpuHotspot"],
  },
  {
    title: "Clocks",
    unit: "MHz",
    keys: ["pCoreClock", "eCoreClock", "gpuClock"],
  },
  { title: "Power", unit: "W", keys: ["cpuPackagePower", "gpuPower"] },
];

const AGGREGATES = new Map(KPI_DEFINITIONS.map((d) => [d.key, d.aggregate]));

@Component({
  selector: "app-live-page",
  imports: [KpiTile, TimeSeriesChart],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="visually-hidden">Live</h1>
    @switch (telemetry.connection()) {
      @case ("stale") {
        <p class="notice" role="status">
          No readings: LibreHardwareMonitor is unreachable. Start it as
          administrator and turn on
          <strong>Options → Remote Web Server → Run</strong> (port 8085). This
          page updates by itself once it answers.
        </p>
      }
      @case ("down") {
        <p class="notice" role="status">
          No readings: the agent isn't responding. Start it with
          <code>npm run dev</code>; this page reconnects by itself.
        </p>
      }
    }
    <section class="tiles" aria-label="Key metrics">
      @for (kpi of tiles(); track kpi.key) {
        <app-kpi-tile [kpi]="kpi" />
      } @empty {
        <p>No tiles pinned. Choose some in Settings.</p>
      }
    </section>
    <section class="charts" aria-label="Last 5 minutes">
      @for (chart of charts(); track chart.title) {
        <app-time-series-chart
          [title]="chart.title"
          [unit]="chart.unit"
          [series]="chart.series"
        />
      }
    </section>
  `,
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }
    .notice {
      margin: 0;
      padding: 12px 16px;
      border-radius: 8px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
      /* Connection starts as "down" until the first event: wait 1 s so a normal load doesn't flash it. */
      animation: appear 0s 1s both;
    }
    @keyframes appear {
      from {
        visibility: hidden;
        height: 0;
        padding-block: 0;
      }
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
      gap: 12px;
    }
    .charts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
      gap: 12px;
    }
  `,
})
export default class LivePage {
  protected readonly telemetry = inject(TelemetryService);
  private readonly title = inject(Title);
  private readonly settings = inject(SettingsService).settings;

  private readonly kpisByKey = computed(
    () => new Map(this.telemetry.kpis().map((k) => [k.key, k])),
  );

  /** Pinned tiles in the saved order, colored with the saved thresholds. */
  protected readonly tiles = computed(() => {
    const { pinnedTiles, thresholds } = this.settings();
    const kpis = this.kpisByKey();
    const keys = pinnedTiles ?? KPI_DEFINITIONS.map((d) => d.key);
    return keys.flatMap((key) => {
      const kpi = kpis.get(key as KpiKey);
      if (!kpi) return []; // unknown key saved by an older version
      const custom = thresholds[key];
      return [custom ? { ...kpi, level: levelOf(kpi.value, custom) } : kpi];
    });
  });

  /** Each chart line is a KPI over the 5-minute history, aggregated the same way as its tile. */
  protected readonly charts = computed(() => {
    const history = this.telemetry.history();
    const kpis = this.kpisByKey();
    return CHARTS.map((chart) => ({
      ...chart,
      series: chart.keys
        .map((key) => kpis.get(key))
        .filter((kpi): kpi is Kpi => !!kpi && kpi.sensorIds.length > 0)
        .map((kpi): ChartSeries => ({
          name: kpi.label,
          data: history.map((p) => [
            p.ts,
            aggregate(
              AGGREGATES.get(kpi.key) ?? "first",
              kpi.sensorIds.map((id) => p.values.get(id)),
            ),
          ]),
        })),
    }));
  });

  constructor() {
    // Side effect: show the CPU temperature in the browser tab while this page is open.
    effect(() => {
      const temp = this.kpisByKey().get("cpuPackageTemp")?.value;
      this.title.setTitle(
        temp == null
          ? "Live · PC Dashboard"
          : `${Math.round(temp)}°C · Live · PC Dashboard`,
      );
    });
  }
}
