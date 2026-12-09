import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import type { EChartsCoreOption, EChartsType } from "echarts/core";
import { NgxEchartsDirective } from "ngx-echarts";

export interface ChartSeries {
  name: string;
  /** `[epochMs, value]` pairs; `null` leaves a gap. */
  data: readonly (readonly [number, number | null])[];
}

export interface ReferenceLine {
  label: string;
  value: number;
}

/**
 * A line chart over time. The layout (`options`) and the data (`merge`) are separate computeds:
 * new data merges into the existing chart instead of rebuilding it every second.
 */
@Component({
  selector: "app-time-series-chart",
  imports: [NgxEchartsDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 class="title">
      {{ title() }}
      @if (unit()) {
        <span class="unit">({{ unit() }})</span>
      }
    </h2>
    <div
      echarts
      class="chart"
      role="img"
      [attr.aria-label]="ariaLabel()"
      [options]="options()"
      [merge]="data()"
      theme="dark"
      (chartInit)="joinGroup($event)"
    ></div>
  `,
  styles: `
    :host {
      display: block;
      background: var(--mat-sys-surface-container);
      border-radius: var(--mat-sys-corner-medium);
      padding: 12px 12px 0;
    }
    .title {
      font: var(--mat-sys-title-small);
      margin: 0 0 4px;
    }
    .unit {
      color: var(--mat-sys-on-surface-variant);
    }
    .chart {
      height: var(--chart-height, 240px);
    }
  `,
})
export class TimeSeriesChart {
  readonly title = input.required<string>();
  readonly unit = input("");
  readonly series = input.required<readonly ChartSeries[]>();
  /** Adds mouse-wheel zoom and a range slider. Usage: `<app-time-series-chart zoom />`. */
  readonly zoom = input(false, { transform: booleanAttribute });
  /** Horizontal lines, e.g. the frame time of the monitor's refresh rate. */
  readonly referenceLines = input<readonly ReferenceLine[]>([]);
  /** Fixed x range (epoch ms). Charts given the same range line up exactly. */
  readonly xRange = input<readonly [number, number]>();
  /** Charts with the same group share tooltip and zoom (ECharts `connect`). */
  readonly group = input<string>();

  /** Only the names shape the layout; comparing them stops `options` from rebuilding on new data. */
  private readonly seriesNames = computed(
    () => this.series().map((s) => s.name),
    {
      equal: (a, b) =>
        a.length === b.length && a.every((name, i) => name === b[i]),
    },
  );

  protected readonly ariaLabel = computed(() => {
    const latest = this.series()
      .map(
        (s) =>
          `${s.name} ${formatValue(s.data.at(-1)?.[1] ?? null)} ${this.unit()}`,
      )
      .join(", ");
    return `${this.title()} chart. Latest: ${latest || "no data"}`;
  });

  protected readonly options = computed<EChartsCoreOption>(() => {
    const unit = this.unit();
    const zoom = this.zoom();
    const range = this.xRange();
    const refs = this.referenceLines();
    return {
      backgroundColor: "transparent",
      animation: false,
      grid: { left: 48, right: 16, top: 36, bottom: zoom ? 60 : 24 },
      legend: { type: "scroll", top: 0, data: this.seriesNames() },
      tooltip: {
        trigger: "axis",
        valueFormatter: (v: unknown) =>
          typeof v === "number" ? `${formatValue(v)} ${unit}` : "—",
      },
      xAxis: { type: "time", min: range?.[0], max: range?.[1] },
      dataZoom: zoom
        ? [{ type: "inside" }, { type: "slider", height: 20, bottom: 8 }]
        : [],
      yAxis: { type: "value", scale: true },
      series: this.seriesNames().map((name, i) => ({
        name,
        type: "line",
        showSymbol: false,
        sampling: "lttb",
        // Reference lines hang off the first series so they render once.
        markLine:
          i === 0 && refs.length
            ? {
                symbol: "none",
                silent: true,
                label: { formatter: "{b}", position: "insideEndTop" },
                data: refs.map((r) => ({ name: r.label, yAxis: r.value })),
              }
            : undefined,
      })),
    };
  });

  protected readonly data = computed<EChartsCoreOption>(() => ({
    series: this.series().map((s) => ({ data: s.data })),
  }));

  protected async joinGroup(chart: EChartsType): Promise<void> {
    const group = this.group();
    if (!group) return;
    chart.group = group;
    // Same lazy module the ngx-echarts provider loads, so this adds no download.
    const { echarts } = await import("../../core/charts/echarts");
    echarts.connect(group);
  }
}

const formatValue = (v: number | null) =>
  v === null ? "—" : v >= 100 ? v.toFixed(0) : v.toFixed(v >= 10 ? 1 : 3);
