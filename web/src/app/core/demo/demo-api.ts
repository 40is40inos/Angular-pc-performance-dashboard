import {
  HttpErrorResponse,
  type HttpInterceptorFn,
  type HttpRequest,
  HttpResponse,
} from "@angular/common/http";
import { inject } from "@angular/core";
import type {
  HistoryResponse,
  SensorReading,
  StoredSensor,
} from "@pc-dash/shared";
import { map } from "rxjs";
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
      points: times.flatMap((t, i): [number, number][] => {
        // Stretch the live wave so each bucket is 0.3 s of it: smooth curves at any range, no aliasing.
        const sensor = base.find((r) => r.id === id) as SensorReading;
        const value = demoReadings([sensor], i * 300, () => 0.5)[0].value;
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
  throw new HttpErrorResponse({
    status: 404,
    statusText: "Not available in demo mode",
    url: req.url,
  });
}

/** In demo mode, answers /api/* from fixtures so every page works without the agent. */
export const demoApiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!inject(DEMO_MODE) || !req.url.startsWith("/api/")) return next(req);
  return inject(DemoData).baseReadings$.pipe(map((base) => answer(req, base)));
};
