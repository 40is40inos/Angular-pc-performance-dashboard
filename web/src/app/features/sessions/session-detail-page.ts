import { DatePipe } from "@angular/common";
import { httpResource } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from "@angular/core";
import { form, FormField, FormRoot, maxLength } from "@angular/forms/signals";
import { MatButtonModule } from "@angular/material/button";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatInputModule } from "@angular/material/input";
import { MatProgressBarModule } from "@angular/material/progress-bar";
import { RouterLink } from "@angular/router";
import type {
  HistoryResponse,
  SessionDetail,
  StoredSensor,
} from "@pc-dash/shared";
import { errorMessage, SessionsApi } from "../../core/sessions/sessions-api";
import { type KpiKey, resolveKpis } from "../../core/telemetry/kpis";
import { chartsByUnit } from "../../shared/ui/charts-by-unit";
import { FpsHistogram } from "../../shared/ui/fps-histogram";
import {
  type ChartSeries,
  type ReferenceLine,
  TimeSeriesChart,
} from "../../shared/ui/time-series-chart";
import { MatInputSignalErrors } from "../../shared/ui/mat-input-signal-errors";
import { formatDuration, formatStat } from "./format";

// shortcut: fixed refresh rate for the reference line, becomes a setting in Phase 5.
const REFRESH_HZ = 165;

/** Hardware context shown under the frame times. */
const CONTEXT_KPIS: readonly KpiKey[] = [
  "cpuPackageTemp",
  "gpuTemp",
  "pCoreClock",
  "gpuClock",
  "cpuPackagePower",
  "gpuPower",
];

/**
 * One session: stats, frame times, FPS distribution and what the hardware did meanwhile.
 * All time charts share one x range and one ECharts group, so zoom and tooltip move together.
 */
@Component({
  selector: "app-session-detail-page",
  imports: [
    DatePipe,
    FormField,
    FormRoot,
    FpsHistogram,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatInputSignalErrors,
    MatProgressBarModule,
    RouterLink,
    TimeSeriesChart,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./session-detail-page.html",
  styleUrl: "./session-detail-page.scss",
})
export default class SessionDetailPage {
  /** Route param `:id` (withComponentInputBinding). */
  readonly id = input.required<string>();

  private readonly api = inject(SessionsApi);

  protected readonly session = httpResource<SessionDetail>(
    () => `/api/sessions/${this.id()}`,
  );
  protected readonly detail = computed(() =>
    this.session.hasValue() ? this.session.value() : undefined,
  );

  protected readonly group = computed(() => `session-${this.id()}`);
  protected readonly refLines: readonly ReferenceLine[] = [
    { label: `${REFRESH_HZ} Hz`, value: 1000 / REFRESH_HZ },
  ];

  /**
   * [start, end] in epoch ms. A session still recording ends at its last frame.
   * Compared by value: saving the tag replaces the session object but not its window,
   * and must not refetch the hardware history.
   */
  protected readonly window = computed(
    (): readonly [number, number] | undefined => {
      const s = this.detail();
      if (!s) return undefined;
      return [
        s.startedAt,
        s.endedAt ?? s.startedAt + (s.frameTimes.t.at(-1) ?? 0),
      ];
    },
    { equal: (a, b) => a?.[0] === b?.[0] && a?.[1] === b?.[1] },
  );

  /** Same reference across tag edits, so the frame charts don't rebuild. */
  private readonly frames = computed(() => this.detail()?.frameTimes);

  protected readonly stats = computed(() => {
    const s = this.detail();
    if (!s) return [];
    return [
      { label: "Avg FPS", value: formatStat(s.avgFps) },
      { label: "1% low", value: formatStat(s.p1Low) },
      { label: "0.1% low", value: formatStat(s.p01Low) },
      { label: "Frame time p50", value: `${formatStat(s.frametimeP50, 2)} ms` },
      { label: "Frame time p99", value: `${formatStat(s.frametimeP99, 2)} ms` },
      { label: "Duration", value: formatDuration(s) },
      { label: "Frames", value: String(s.frames) },
    ];
  });

  protected readonly frameTimes = computed((): ChartSeries[] => {
    const frames = this.frames();
    const start = this.window()?.[0];
    if (!frames || start === undefined) return [];
    const { t, ft } = frames;
    return [
      {
        name: "Frame time",
        data: t.map((ms, i) => [start + ms, ft[i]] as const),
      },
    ];
  });

  protected readonly frametimeValues = computed(() => this.frames()?.ft ?? []);

  // Hardware context: resolve the KPI sensors, then fetch their history for the session window.
  private readonly sensorList = httpResource<StoredSensor[]>(
    () => "/api/history/sensors",
    { defaultValue: [] },
  );
  private readonly contextIds = computed(() =>
    resolveKpis(this.sensorList.value())
      .filter((k) => CONTEXT_KPIS.includes(k.key))
      .flatMap((k) => k.sensorIds.slice(0, 1)),
  );
  protected readonly context = httpResource<HistoryResponse>(() => {
    const range = this.window();
    const ids = this.contextIds();
    if (!range || ids.length === 0) return undefined;
    const [from, to] = range;
    // 1 s buckets keep the raw resolution; long sessions get ~600 points per series.
    const step = Math.max(1000, Math.ceil((to - from) / 600 / 1000) * 1000);
    return {
      url: "/api/history",
      params: { sensors: ids.join(","), from, to, step },
    };
  });
  protected readonly contextCharts = computed(() =>
    chartsByUnit(this.context.hasValue() ? this.context.value() : undefined),
  );

  /**
   * Tag and notes. `linkedSignal` gives an editable copy that resets whenever the loaded
   * session changes, and Signal Forms edits it in place.
   */
  private readonly meta = linkedSignal(() => ({
    tag: this.detail()?.tag ?? "",
    notes: this.detail()?.notes ?? "",
  }));
  protected readonly saved = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly metaForm = form(
    this.meta,
    (path) => {
      maxLength(path.tag, 64, { message: "64 characters at most." });
      maxLength(path.notes, 2000, { message: "2000 characters at most." });
    },
    {
      submission: {
        action: async (field) => {
          this.saved.set(false);
          this.saveError.set(null);
          try {
            const updated = await this.api.update(
              Number(this.id()),
              field().value(),
            );
            this.session.update(
              (s) => s && { ...s, tag: updated.tag, notes: updated.notes },
            );
            this.saved.set(true);
          } catch (err) {
            this.saveError.set(errorMessage(err));
          }
          return undefined;
        },
      },
    },
  );
}
