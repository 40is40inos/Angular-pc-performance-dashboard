import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import type { FpsSession } from "@pc-dash/shared";
import { Subject } from "rxjs";
import { DEMO_MODE } from "../../core/demo/demo-mode";
import { TelemetrySource } from "../../core/telemetry/telemetry-source";
import type { SourceEvent } from "../../core/telemetry/telemetry.reducer";
import SessionsPage from "./sessions-page";

const session: FpsSession = {
  id: 7,
  process: "cs2.exe",
  startedAt: 0,
  endedAt: 20_000,
  frames: 6000,
  avgFps: 301.4,
  p1Low: 250,
  p01Low: 240,
  frametimeP50: 3.3,
  frametimeP95: 3.8,
  frametimeP99: 4,
  tag: "stock",
  notes: "",
};

describe("SessionsPage", () => {
  let events: Subject<SourceEvent>;

  beforeEach(() => {
    events = new Subject();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: DEMO_MODE, useValue: false },
        { provide: TelemetrySource, useValue: { connect: () => events } },
      ],
    });
  });

  function render() {
    const page = TestBed.createComponent(SessionsPage);
    TestBed.tick();
    return {
      page,
      el: page.nativeElement as HTMLElement,
      http: TestBed.inject(HttpTestingController),
    };
  }

  function type(el: HTMLElement, value: string) {
    const input = el.querySelector("input") as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event("input"));
    input.dispatchEvent(new Event("blur"));
  }

  it("lists past sessions with a link to each", async () => {
    const { page, el, http } = render();
    http.expectOne("/api/sessions").flush([session]);
    await page.whenStable();
    const link = el.querySelector<HTMLAnchorElement>("td a");
    expect(link?.getAttribute("href")).toBe("/sessions/7");
    expect(el.textContent).toContain("301");
    expect(el.textContent).toContain("stock");
  });

  it("validates the executable name before sending anything", async () => {
    const { page, el, http } = render();
    http.expectOne("/api/sessions").flush([]);
    type(el, "notepad");
    el.querySelector("form")?.dispatchEvent(new Event("submit"));
    await page.whenStable();
    http.expectNone("/api/sessions/start");
    expect(el.textContent).toContain("Use the .exe file name");
  });

  it("starts a recording and shows the agent's error", async () => {
    const { page, el, http } = render();
    http.expectOne("/api/sessions").flush([]);
    type(el, "cs2.exe");
    el.querySelector("form")?.dispatchEvent(new Event("submit"));
    const req = http.expectOne("/api/sessions/start");
    expect(req.request.body).toEqual({ process: "cs2.exe" });
    req.flush(
      { message: "PresentMon needs admin rights." },
      { status: 403, statusText: "Forbidden" },
    );
    await page.whenStable();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      "PresentMon needs admin rights.",
    );
  });

  it("shows live FPS while recording and refetches the list when it changes", async () => {
    const { page, el, http } = render();
    http.expectOne("/api/sessions").flush([]);
    events.next({
      type: "session",
      state: "recording",
      session: { ...session, endedAt: null },
      error: null,
    });
    events.next({
      type: "fps",
      sessionId: 7,
      ts: 1,
      fps: 144,
      maxFrametimeMs: 9,
    });
    TestBed.tick();
    http.expectOne("/api/sessions").flush([{ ...session, endedAt: null }]);
    await page.whenStable();
    expect(el.textContent).toContain("Recording cs2.exe");
    expect(el.querySelector(".fps-value")?.textContent).toBe("144");
    http.verify();
  });
});
