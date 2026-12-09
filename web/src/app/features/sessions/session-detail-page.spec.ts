import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { DeferBlockBehavior, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import {
  flattenLhm,
  type LhmNode,
  type SessionDetail,
  type StoredSensor,
} from "@pc-dash/shared";
import { NEVER } from "rxjs";
import { TelemetrySource } from "../../core/telemetry/telemetry-source";
import fixture from "../../../../../fixtures/lhm-sample.synthetic.json";
import {
  type ChartSeries,
  type ReferenceLine,
  TimeSeriesChart,
} from "../../shared/ui/time-series-chart";
import SessionDetailPage from "./session-detail-page";

@Component({
  selector: "app-time-series-chart",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FakeChart {
  readonly title = input("");
  readonly unit = input("");
  readonly series = input.required<readonly ChartSeries[]>();
  readonly zoom = input(false);
  readonly referenceLines = input<readonly ReferenceLine[]>([]);
  readonly xRange = input<readonly [number, number]>();
  readonly group = input<string>();
}

const detail: SessionDetail = {
  id: 7,
  process: "cs2.exe",
  startedAt: 1_000_000,
  endedAt: 1_000_010,
  frames: 2,
  avgFps: 200,
  p1Low: 190,
  p01Low: 180,
  frametimeP50: 5,
  frametimeP95: 5,
  frametimeP99: 5.2,
  tag: "stock",
  notes: "",
  frameTimes: { t: [5, 10], ft: [5, 5] },
};

const sensors: StoredSensor[] = flattenLhm(fixture as LhmNode, 0).map(
  ({ id, hardware, name, type, unit }) => ({ id, hardware, name, type, unit }),
);

describe("SessionDetailPage", () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        // Stream "down": settings are not requested, so the defaults (165 Hz) apply.
        { provide: TelemetrySource, useValue: { connect: () => NEVER } },
      ],
      // Keep @defer placeholders: viewport triggers need a real layout.
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    TestBed.overrideComponent(SessionDetailPage, {
      remove: { imports: [TimeSeriesChart] },
      add: { imports: [FakeChart] },
    });
    // @defer dependencies load asynchronously, so the component must be compiled first.
    await TestBed.compileComponents();
  });

  async function render() {
    const http = TestBed.inject(HttpTestingController);
    const page = TestBed.createComponent(SessionDetailPage);
    page.componentRef.setInput("id", "7");
    TestBed.tick();
    http.expectOne("/api/history/sensors").flush(sensors);
    http.expectOne("/api/sessions/7").flush(detail);
    // Not whenStable(): the hardware-context request stays pending until a test flushes it.
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    return { page, http, el: page.nativeElement as HTMLElement };
  }

  it("shows the stats and draws frame times on the session window", async () => {
    const { page, el, http } = await render();
    expect(el.textContent).toContain("200");
    expect(el.textContent).toContain("5.20 ms");
    const chart = page.debugElement.query(
      (d) => d.componentInstance instanceof FakeChart,
    ).componentInstance as FakeChart;
    expect(chart.series()[0].data).toEqual([
      [1_000_005, 5],
      [1_000_010, 5],
    ]);
    expect(chart.xRange()).toEqual([1_000_000, 1_000_010]);
    expect(chart.referenceLines()[0].value).toBeCloseTo(1000 / 165);

    // Hardware context for the same window, from the KPI sensors.
    const ctx = http.expectOne((r) => r.url === "/api/history");
    expect(ctx.request.params.get("from")).toBe("1000000");
    expect(ctx.request.params.get("to")).toBe("1000010");
    expect(
      ctx.request.params.get("sensors")?.split(",").length,
    ).toBeGreaterThan(2);
  });

  it("saves the tag and notes", async () => {
    const { page, el, http } = await render();
    http
      .expectOne((r) => r.url === "/api/history")
      .flush({ from: 0, to: 0, stepMs: 1000, series: [] });
    const notes = el.querySelector("textarea") as HTMLTextAreaElement;
    notes.value = "1440p high";
    notes.dispatchEvent(new Event("input"));
    el.querySelector("form")?.dispatchEvent(new Event("submit"));
    const req = http.expectOne("/api/sessions/7");
    expect(req.request.method).toBe("PATCH");
    expect(req.request.body).toEqual({ tag: "stock", notes: "1440p high" });
    req.flush({ ...detail, notes: "1440p high" });
    await page.whenStable();
    expect(el.textContent).toContain("Saved.");
  });
});
