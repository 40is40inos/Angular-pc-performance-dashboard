import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import type { SessionDetail } from "@pc-dash/shared";
import ComparePage from "./compare-page";
import { type CurveSeries, PercentileChart } from "./percentile-chart";

@Component({
  selector: "app-percentile-chart",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FakeCurve {
  readonly series = input.required<readonly CurveSeries[]>();
}

const session = (id: number, avgFps: number, tag: string): SessionDetail => ({
  id,
  process: "game.exe",
  startedAt: id * 100_000,
  endedAt: id * 100_000 + 20_000,
  frames: 3,
  avgFps,
  p1Low: 90,
  p01Low: 80,
  frametimeP50: 10,
  frametimeP95: 11,
  frametimeP99: 12,
  tag,
  notes: "",
  frameTimes: { t: [10, 20, 30], ft: [10, 10, 10] },
});

describe("ComparePage", () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    TestBed.overrideComponent(ComparePage, {
      remove: { imports: [PercentileChart] },
      add: { imports: [FakeCurve] },
    });
  });

  it("loads both sessions from the query params and shows deltas and curves", async () => {
    const http = TestBed.inject(HttpTestingController);
    const page = TestBed.createComponent(ComparePage);
    page.componentRef.setInput("a", "1");
    page.componentRef.setInput("b", "2");
    TestBed.tick();
    http
      .expectOne("/api/sessions")
      .flush([session(1, 100, "stock"), session(2, 110, "uv")]);
    http.expectOne("/api/history/sensors").flush([]);
    http.expectOne("/api/sessions/1").flush(session(1, 100, "stock"));
    http.expectOne("/api/sessions/2").flush(session(2, 110, "uv"));
    await page.whenStable();

    const el = page.nativeElement as HTMLElement;
    const avgRow = [...el.querySelectorAll("tr")].find((r) =>
      r.textContent.includes("Avg FPS"),
    );
    expect(avgRow?.textContent.replace(/\s+/g, " ")).toContain("+10 (+10%)");
    expect(avgRow?.querySelector(".better")).not.toBeNull();
    const curve = page.debugElement.query(
      (d) => d.componentInstance instanceof FakeCurve,
    ).componentInstance as FakeCurve;
    expect(curve.series().map((s) => s.name)).toEqual(["A: stock", "B: uv"]);
  });
});
