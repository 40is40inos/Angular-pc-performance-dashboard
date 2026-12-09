import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideNativeDateAdapter } from "@angular/material/core";
import { provideRouter } from "@angular/router";
import type { HistoryResponse } from "@pc-dash/shared";
import { NEVER } from "rxjs";
import { TelemetrySource } from "../../core/telemetry/telemetry-source";
import {
  type ChartSeries,
  TimeSeriesChart,
} from "../../shared/ui/time-series-chart";
import HistoryPage, { pickStep } from "./history-page";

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
}

const response: HistoryResponse = {
  from: 0,
  to: 3_600_000,
  stepMs: 5000,
  series: [
    {
      id: "/cpu/t",
      hardware: "CPU",
      name: "Package",
      type: "temperature",
      unit: "°C",
      points: [[0, 70]],
    },
    {
      id: "/gpu/t",
      hardware: "GPU",
      name: "Core",
      type: "temperature",
      unit: "°C",
      points: [[0, 60]],
    },
    {
      id: "/gpu/c",
      hardware: "GPU",
      name: "Core",
      type: "clock",
      unit: "MHz",
      points: [[0, 2700]],
    },
  ],
};

describe("HistoryPage", () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNativeDateAdapter(),
        { provide: TelemetrySource, useValue: { connect: () => NEVER } },
      ],
    });
    TestBed.overrideComponent(HistoryPage, {
      remove: { imports: [TimeSeriesChart] },
      add: { imports: [FakeChart] },
    });
  });

  it("requests the sensors and range from the query params and draws one chart per unit", async () => {
    const http = TestBed.inject(HttpTestingController);
    const page = TestBed.createComponent(HistoryPage);
    page.componentRef.setInput("sensors", "/cpu/t,/gpu/t,/gpu/c");
    page.componentRef.setInput("range", "6h");
    // whenStable() would wait for the pending request; tick() just runs effects + change detection.
    TestBed.tick();

    http.expectOne("/api/history/sensors").flush([]);
    const req = http.expectOne((r) => r.url === "/api/history");
    expect(req.request.params.get("sensors")).toBe("/cpu/t,/gpu/t,/gpu/c");
    const from = Number(req.request.params.get("from"));
    const to = Number(req.request.params.get("to"));
    expect(to - from).toBe(6 * 3_600_000);
    expect(req.request.params.get("step")).toBe(String(pickStep(to - from)));
    req.flush(response);
    await page.whenStable();

    const charts = page.debugElement
      .queryAll((d) => d.componentInstance instanceof FakeChart)
      .map((d) => d.componentInstance as FakeChart);
    expect(charts.map((c) => c.unit())).toEqual(["°C", "MHz"]);
    expect(charts[0].series().map((s) => s.name)).toEqual([
      "CPU · Package",
      "GPU · Core",
    ]);
    http.verify();
  });

  it("does not request history when no sensor is selected", async () => {
    const http = TestBed.inject(HttpTestingController);
    const page = TestBed.createComponent(HistoryPage);
    page.componentRef.setInput("sensors", "");
    // whenStable() would wait for the pending request; tick() just runs effects + change detection.
    TestBed.tick();
    http.expectOne("/api/history/sensors").flush([]);
    http.expectNone((r) => r.url === "/api/history");
    expect((page.nativeElement as HTMLElement).textContent).toContain(
      "Pick one or more sensors",
    );
  });

  it("uses a custom window from the URL", async () => {
    const http = TestBed.inject(HttpTestingController);
    const page = TestBed.createComponent(HistoryPage);
    page.componentRef.setInput("sensors", "/cpu/t");
    page.componentRef.setInput("range", "custom");
    page.componentRef.setInput("from", "1000");
    page.componentRef.setInput("to", "90000000");
    // whenStable() would wait for the pending request; tick() just runs effects + change detection.
    TestBed.tick();
    http.expectOne("/api/history/sensors").flush([]);
    const req = http.expectOne((r) => r.url === "/api/history");
    expect(req.request.params.get("from")).toBe("1000");
    expect(req.request.params.get("to")).toBe("90000000");
  });
});

describe("pickStep", () => {
  it("picks round buckets of at most ~800 points", () => {
    expect(pickStep(3_600_000)).toBe(5000);
    expect(pickStep(7 * 86_400_000)).toBe(900_000);
    expect(pickStep(60_000)).toBe(1000);
  });
});
