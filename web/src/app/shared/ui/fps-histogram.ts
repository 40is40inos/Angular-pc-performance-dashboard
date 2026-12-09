import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import { fpsHistogram } from "@pc-dash/shared";
import type { EChartsCoreOption } from "echarts/core";
import { NgxEchartsDirective } from "ngx-echarts";

/** How many frames ran at each FPS (10 FPS bins). */
@Component({
  selector: "app-fps-histogram",
  imports: [NgxEchartsDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 class="title">FPS distribution</h2>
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
      height: var(--chart-height, 240px);
    }
  `,
})
export class FpsHistogram {
  readonly frametimes = input.required<readonly number[]>();

  private readonly bins = computed(() => fpsHistogram(this.frametimes(), 10));

  protected readonly ariaLabel = computed(() => {
    const top = [...this.bins()].sort((a, b) => b.count - a.count)[0];
    return top
      ? `FPS histogram. Most frames ran at ${top.fps}–${top.fps + 10} FPS.`
      : "FPS histogram, no frames.";
  });

  protected readonly options = computed<EChartsCoreOption>(() => ({
    backgroundColor: "transparent",
    animation: false,
    grid: { left: 56, right: 16, top: 16, bottom: 40 },
    tooltip: { trigger: "axis" },
    xAxis: {
      type: "category",
      name: "FPS",
      nameLocation: "middle",
      nameGap: 26,
      data: this.bins().map((b) => b.fps),
    },
    yAxis: { type: "value", name: "frames" },
    series: [{ type: "bar", data: this.bins().map((b) => b.count) }],
  }));
}
