import {
  HttpErrorResponse,
  type HttpInterceptorFn,
  type HttpRequest,
  HttpResponse,
} from "@angular/common/http";
import { inject } from "@angular/core";
import {
  DEFAULT_SETTINGS,
  type FpsSession,
  type HistoryResponse,
  type RecorderStatus,
  type SensorReading,
  type SessionDetail,
  type Settings,
  type StoredSensor,
  type UpdateSessionRequest,
} from "@pc-dash/shared";
import { map, of } from "rxjs";
import { demoReadings } from "./demo-data";
import { DemoData } from "./demo-data.service";
import { DEMO_MODE } from "./demo-mode";

const MAX_POINTS = 2000;

/** Same contract as the agent's /api/history, generated from the fixture. */
export function demoHistory(
  base: readonly SensorReading[],
  ids: readonly string[],
  from: number,
  to: number,
  stepMs: number,
): HistoryResponse {
  const step = Math.max(stepMs, Math.ceil((to - from) / MAX_POINTS));
  const wanted = base.filter((r) => ids.includes(r.id));
  const times: number[] = [];
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) times.push(t);
  return {
    from,
    to,
    stepMs: step,
    series: wanted.map(({ id, hardware, name, type, unit }) => ({
      id,
      hardware,
      name,
      type,
      unit,
      points: times.flatMap((t): [number, number][] => {
        // Stretch the live wave so each bucket is 0.3 s of it: smooth curves at any range, no aliasing.
        // Based on absolute time, so two windows (e.g. two sessions) get different values.
        const sensor = base.find((r) => r.id === id) as SensorReading;
        const value = demoReadings([sensor], (t / step) * 300, () => 0.5)[0]
          .value;
        return value === null ? [] : [[t, value]];
      }),
    })),
  };
}

function answer(req: HttpRequest<unknown>, base: readonly SensorReading[]) {
  const path = req.url.split("?")[0];
  if (req.method === "GET" && path === "/api/history/sensors") {
    const sensors: StoredSensor[] = base.map(
      ({ id, hardware, name, type, unit }) => ({
        id,
        hardware,
        name,
        type,
        unit,
      }),
    );
    return new HttpResponse({ status: 200, body: sensors });
  }
  if (req.method === "GET" && path === "/api/history") {
    const p = req.params;
    const body = demoHistory(
      base,
      (p.get("sensors") ?? "").split(",").filter(Boolean),
      Number(p.get("from")),
      Number(p.get("to")),
      Number(p.get("step") ?? 1000),
    );
    return new HttpResponse({ status: 200, body });
  }
  return notFound(req);
}

function notFound(req: HttpRequest<unknown>): never {
  throw new HttpErrorResponse({
    status: 404,
    statusText: "Not available in demo mode",
    url: req.url,
  });
}

const summary = ({ frameTimes, ...session }: SessionDetail): FpsSession => {
  void frameTimes;
  return session;
};

function answerSessions(req: HttpRequest<unknown>, sessions: SessionDetail[]) {
  const path = req.url.split("?")[0];
  if (req.method === "GET" && path === "/api/sessions") {
    return new HttpResponse({ status: 200, body: sessions.map(summary) });
  }
  if (req.method === "GET" && path === "/api/sessions/current") {
    const body: RecorderStatus = { state: "idle", session: null, error: null };
    return new HttpResponse({ status: 200, body });
  }
  if (req.method === "POST") {
    throw new HttpErrorResponse({
      status: 503,
      error: {
        message: "Recording needs the agent; the demo only replays fixtures.",
      },
      url: req.url,
    });
  }
  const id = Number(/^\/api\/sessions\/(\d+)$/.exec(path)?.[1]);
  const session = sessions.find((s) => s.id === id) ?? notFound(req);
  if (req.method === "GET")
    return new HttpResponse({ status: 200, body: session });
  if (req.method === "PATCH") {
    // shortcut: edits live in memory until reload, fine for a demo.
    const { tag, notes } = req.body as UpdateSessionRequest;
    if (tag !== undefined) session.tag = tag;
    if (notes !== undefined) session.notes = notes;
    return new HttpResponse({ status: 200, body: summary(session) });
  }
  return notFound(req);
}

const SETTINGS_KEY = "pcdash.demo.settings";

/** Demo settings live in localStorage, so they survive a reload of the demo site. */
function answerSettings(req: HttpRequest<unknown>) {
  if (req.method === "PUT") {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(req.body));
    return new HttpResponse({ status: 200, body: req.body as Settings });
  }
  const stored = localStorage.getItem(SETTINGS_KEY);
  const body: Settings = stored
    ? { ...DEFAULT_SETTINGS, ...(JSON.parse(stored) as Partial<Settings>) }
    : DEFAULT_SETTINGS;
  return new HttpResponse({ status: 200, body });
}

/** In demo mode, answers /api/* from fixtures so every page works without the agent. */
export const demoApiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!inject(DEMO_MODE) || !req.url.startsWith("/api/")) return next(req);
  if (req.url === "/api/settings") return of(answerSettings(req));
  const data = inject(DemoData);
  if (req.url.startsWith("/api/sessions")) {
    return data.sessions$.pipe(
      map((sessions) => answerSessions(req, sessions)),
    );
  }
  return data.baseReadings$.pipe(map((base) => answer(req, base)));
};
