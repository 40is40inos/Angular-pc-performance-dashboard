import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Title } from "@angular/platform-browser";
import { flattenLhm, type LhmNode } from "@pc-dash/shared";
import { Subject } from "rxjs";
import fixture from "../../../../../fixtures/lhm-sample.synthetic.json";
import { TelemetrySource } from "../../core/telemetry/telemetry-source";
import type { SourceEvent } from "../../core/telemetry/telemetry.reducer";
import {
  type ChartSeries,
  TimeSeriesChart,
} from "../../shared/ui/time-series-chart";
import LivePage from "./live-page";

// ECharts needs a real canvas; the page logic is what's under test here.
@Component({
  selector: "app-time-series-chart",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FakeChart {
  readonly title = input.required<string>();
  readonly unit = input("");
  readonly series = input.required<readonly ChartSeries[]>();
}

describe("LivePage", () => {
  const events = new Subject<SourceEvent>();

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: TelemetrySource, useValue: { connect: () => events } },
      ],
    });
    TestBed.overrideComponent(LivePage, {
      remove: { imports: [TimeSeriesChart] },
      add: { imports: [FakeChart] },
    });
  });

  it("renders 11 tiles, 3 charts and the CPU temp in the tab title from the stream", async () => {
    const page = TestBed.createComponent(LivePage);
    const el = page.nativeElement as HTMLElement;
    events.next({
      type: "snapshot",
      status: "live",
      ts: 1000,
      readings: flattenLhm(fixture as LhmNode, 1000),
    });
    await page.whenStable();

    expect(el.querySelectorAll("app-kpi-tile")).toHaveLength(11);
    expect(el.querySelector("app-kpi-tile")?.textContent).toContain("71");

    const charts = page.debugElement.queryAll(
      (d) => d.componentInstance instanceof FakeChart,
    );
    expect(
      charts.map((c) => (c.componentInstance as FakeChart).title()),
    ).toEqual(["Temperatures", "Clocks", "Power"]);
    const temps = (charts[0].componentInstance as FakeChart).series();
    expect(temps.map((s) => s.name)).toEqual([
      "CPU package",
      "Hottest core",
      "GPU temp",
      "GPU hotspot",
    ]);
    expect(temps[0].data).toEqual([[1000, 71]]);

    expect(TestBed.inject(Title).getTitle()).toBe("71°C · Live · PC Dashboard");
  });
});
