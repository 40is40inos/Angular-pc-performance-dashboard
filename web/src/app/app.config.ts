import { provideHttpClient, withFetch } from "@angular/common/http";
import {
  type ApplicationConfig,
  inject,
  provideBrowserGlobalErrorListeners,
} from "@angular/core";
import { provideRouter, withComponentInputBinding } from "@angular/router";
import { provideEchartsCore } from "ngx-echarts";
import { routes } from "./app.routes";
import { DEMO_MODE } from "./core/demo/demo-mode";
import { DemoTelemetrySource } from "./core/demo/demo-telemetry-source";
import {
  SseTelemetrySource,
  TelemetrySource,
} from "./core/telemetry/telemetry-source";

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withFetch()),
    // ECharts is downloaded only when the first chart renders.
    provideEchartsCore({
      echarts: () => import("./core/charts/echarts").then((m) => m.echarts),
    }),
    {
      provide: TelemetrySource,
      useFactory: () =>
        inject(DEMO_MODE)
          ? new DemoTelemetrySource()
          : new SseTelemetrySource(),
    },
  ],
};
