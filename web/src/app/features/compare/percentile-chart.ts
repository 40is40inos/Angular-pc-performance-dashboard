import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import type { EChartsCoreOption } from "echarts/core";
import { NgxEchartsDirective } from "ngx-echarts";

export interface CurveSeries {
  name: string;
  data: readonly [number, number][];
}

/** Frame time by percentile. The right end is the stutter: lower and flatter is smoother. */
@Component({
  selector: "app-percentile-chart",
  imports: [NgxEchartsDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 class="title">Frame time by percentile</h2>
    <div
      echarts
      class="chart"
      role="img"
      [attr.aria-label]="ariaLabel()"
      [options]="options()"
      theme="dark"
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
    .chart {
      height: var(--chart-height, 320px);
    }
  `,
})
export class PercentileChart {
  readonly series = input.required<readonly CurveSeries[]>();

  protected readonly ariaLabel = computed(
    () =>
      "Frame time by percentile. " +
      this.series()
        .map((s) => {
          const p99 = s.data.find(([p]) => p === 99)?.[1];
          return `${s.name}: p99 ${p99?.toFixed(2) ?? "—"} ms`;
        })
        .join("; "),
  );

  protected readonly options = computed<EChartsCoreOption>(() => ({
    backgroundColor: "transparent",
    animation: false,
    grid: { left: 48, right: 16, top: 36, bottom: 60 },
    legend: { top: 0 },
    tooltip: {
      trigger: "axis",
      valueFormatter: (v: unknown) =>
        typeof v === "number" ? `${v.toFixed(2)} ms` : "—",
    },
    xAxis: {
      type: "value",
      name: "percentile",
      nameLocation: "middle",
      nameGap: 26,
      min: 0,
      max: 100,
    },
    yAxis: { type: "value", name: "ms", scale: true },
    // Start zoomed on the tail, where sessions differ most.
    dataZoom: [
      { type: "inside", start: 80, end: 100 },
      { type: "slider", height: 20, bottom: 8, start: 80, end: 100 },
    ],
    series: this.series().map((s) => ({
      name: s.name,
      type: "line",
      showSymbol: false,
      data: s.data,
    })),
  }));
}
