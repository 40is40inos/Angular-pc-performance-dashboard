import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { TestBed } from "@angular/core/testing";
import type { FpsSession, SessionDetail } from "@pc-dash/shared";
import { firstValueFrom, of } from "rxjs";
import { demoApiInterceptor } from "./demo-api";
import { DemoData } from "./demo-data.service";
import { DEMO_MODE } from "./demo-mode";
import { demoSessions } from "./demo-sessions";

const csv = (rows: [string, number][]) =>
  [
    "Application,ProcessID,SwapChainAddress,FrameTime",
    ...rows.map(([chain, ft]) => `game.exe,1,${chain},${ft}`),
  ].join("\n");

describe("demoSessions", () => {
  it("keeps the dominant swap chain, places sessions before now, newest first", () => {
    const now = 10_000_000;
    const sessions = demoSessions(
      [
        {
          csv: csv([
            ["A", 10],
            ["A", 10],
            ["B", 50],
          ]),
          tag: "old",
        },
        { csv: null, tag: "missing" },
        { csv: "<!doctype html>", tag: "not a csv" },
        {
          csv: csv([
            ["A", 5],
            ["A", 5],
          ]),
          tag: "new",
        },
      ],
      now,
    );
    expect(sessions.map((s) => s.tag)).toEqual(["new", "old"]);
    expect(sessions.map((s) => s.id)).toEqual([2, 1]);
    const [newest, oldest] = sessions;
    expect(newest.frameTimes).toEqual({ t: [5, 10], ft: [5, 5] });
    expect(newest.endedAt).toBe(now - 60_000);
    expect(newest.avgFps).toBe(200);
    expect(oldest.frames).toBe(2); // swap chain B dropped
    expect(oldest.endedAt).toBeLessThan(newest.startedAt);
  });
});

describe("demo sessions API", () => {
  const session: SessionDetail = {
    ...demoSessions([{ csv: csv([["A", 10]]), tag: "stock" }], 1e9)[0],
  };

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([demoApiInterceptor])),
        { provide: DEMO_MODE, useValue: true },
        {
          provide: DemoData,
          useValue: { sessions$: of([session]), baseReadings$: of([]) },
        },
      ],
    });
    return TestBed.inject(HttpClient);
  }

  it("lists sessions without their frames and serves one with them", async () => {
    const http = setup();
    const list = await firstValueFrom(http.get<FpsSession[]>("/api/sessions"));
    expect(list).toHaveLength(1);
    expect("frameTimes" in list[0]).toBe(false);
    const one = await firstValueFrom(
      http.get<SessionDetail>("/api/sessions/1"),
    );
    expect(one.frameTimes.ft).toEqual([10]);
  });

  it("saves tag edits in memory and refuses to record", async () => {
    const http = setup();
    const updated = await firstValueFrom(
      http.patch<FpsSession>("/api/sessions/1", { notes: "hello" }),
    );
    expect(updated).toMatchObject({ tag: "stock", notes: "hello" });
    const err = await firstValueFrom(
      http.post("/api/sessions/start", { process: "a.exe" }),
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpErrorResponse);
    expect((err as HttpErrorResponse).status).toBe(503);
  });
});
