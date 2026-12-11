import {
  ChangeDetectionStrategy,
  Component,
  input,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Title } from "@angular/platform-browser";
import {
  DEFAULT_SETTINGS,
  flattenLhm,
  type LhmNode,
  type Settings,
} from "@pc-dash/shared";
import { Subject } from "rxjs";
import fixture from "../../../../../fixtures/lhm-sample.synthetic.json";
import { SettingsService } from "../../core/settings/settings.service";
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
  const settings = signal<Settings>(DEFAULT_SETTINGS);

  beforeEach(() => {
    settings.set(DEFAULT_SETTINGS);
    TestBed.configureTestingModule({
      providers: [
        { provide: TelemetrySource, useValue: { connect: () => events } },
        { provide: SettingsService, useValue: { settings } },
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

  it("shows only pinned tiles, in the saved order, with saved thresholds", async () => {
    settings.set({
      ...DEFAULT_SETTINGS,
      pinnedTiles: ["gpuTemp", "cpuPackageTemp"],
      thresholds: { cpuPackageTemp: { warn: 60, crit: 70 } },
    });
    const page = TestBed.createComponent(LivePage);
    const el = page.nativeElement as HTMLElement;
    events.next({
      type: "snapshot",
      status: "live",
      ts: 1000,
      readings: flattenLhm(fixture as LhmNode, 1000),
    });
    await page.whenStable();

    const tiles = [...el.querySelectorAll("app-kpi-tile")];
    expect(tiles.map((t) => t.textContent)).toEqual([
      expect.stringContaining("GPU temp"),
      expect.stringContaining("CPU package"),
    ]);
    // 71 °C is above the custom crit of 70.
    expect(tiles[1].textContent).toContain("Hot");
  });

  it("explains why there are no readings: agent down, then LHM unreachable, then gone when live", async () => {
    const page = TestBed.createComponent(LivePage);
    const notice = () =>
      (page.nativeElement as HTMLElement).querySelector(".notice")
        ?.textContent ?? null;
    await page.whenStable();
    expect(notice()).toContain("agent isn't responding");

    events.next({ type: "snapshot", status: "stale", ts: 1000, readings: [] });
    await page.whenStable();
    expect(notice()).toContain("LibreHardwareMonitor is unreachable");

    events.next({
      type: "snapshot",
      status: "live",
      ts: 2000,
      readings: flattenLhm(fixture as LhmNode, 2000),
    });
    await page.whenStable();
    expect(notice()).toBeNull();
  });
});
