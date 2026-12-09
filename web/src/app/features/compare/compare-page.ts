import { DecimalPipe } from "@angular/common";
import { httpResource } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from "@angular/core";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatProgressBarModule } from "@angular/material/progress-bar";
import { MatSelectModule } from "@angular/material/select";
import { Router, RouterLink } from "@angular/router";
import type {
  FpsSession,
  HistoryResponse,
  SessionDetail,
  StoredSensor,
} from "@pc-dash/shared";
import {
  contextRequest,
  contextSensorIds,
  seriesAverages,
} from "../../core/sessions/session-context";
import { compareStats, percentileCurve } from "./compare-stats";
import { PercentileChart } from "./percentile-chart";

export const sessionLabel = (s: FpsSession) =>
  `#${s.id} ${s.process}${s.tag ? ` · ${s.tag}` : ""} · ${new Date(s.startedAt).toLocaleString()}`;

/**
 * Two sessions side by side, e.g. stock vs undervolt. The URL holds the pair (`?a=1&b=2`),
 * so a comparison can be bookmarked or shared.
 */
@Component({
  selector: "app-compare-page",
  imports: [
    DecimalPipe,
    MatFormFieldModule,
    MatProgressBarModule,
    MatSelectModule,
    PercentileChart,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./compare-page.html",
  styleUrl: "./compare-page.scss",
})
export default class ComparePage {
  // Query params (withComponentInputBinding).
  readonly a = input<string>();
  readonly b = input<string>();

  private readonly router = inject(Router);
  protected readonly selectedA = computed(() =>
    this.a() ? Number(this.a()) : null,
  );
  protected readonly selectedB = computed(() =>
    this.b() ? Number(this.b()) : null,
  );
  protected readonly label = sessionLabel;

  protected readonly sessions = httpResource<FpsSession[]>(
    () => "/api/sessions",
    { defaultValue: [] },
  );
  protected readonly finished = computed(() =>
    this.sessions.value().filter((s) => s.endedAt !== null),
  );

  private readonly detailA = httpResource<SessionDetail>(() =>
    this.a() ? `/api/sessions/${this.a()}` : undefined,
  );
  private readonly detailB = httpResource<SessionDetail>(() =>
    this.b() ? `/api/sessions/${this.b()}` : undefined,
  );
  protected readonly sessionA = computed(() =>
    this.detailA.hasValue() ? this.detailA.value() : undefined,
  );
  protected readonly sessionB = computed(() =>
    this.detailB.hasValue() ? this.detailB.value() : undefined,
  );
  protected readonly loading = computed(
    () => this.detailA.isLoading() || this.detailB.isLoading(),
  );
  protected readonly error = computed(
    () =>
      !!(this.detailA.error() ?? this.detailB.error() ?? this.sessions.error()),
  );

  protected readonly rows = computed(() => {
    const a = this.sessionA();
    const b = this.sessionB();
    return a && b ? compareStats(a, b) : [];
  });

  protected readonly curves = computed(() =>
    [
      { name: "A", s: this.sessionA() },
      { name: "B", s: this.sessionB() },
    ].flatMap(({ name, s }) =>
      s
        ? [
            {
              name: `${name}: ${s.tag || s.process}`,
              data: percentileCurve(s.frameTimes.ft),
            },
          ]
        : [],
    ),
  );

  // Average hardware readings over each session's window.
  private readonly sensorList = httpResource<StoredSensor[]>(
    () => "/api/history/sensors",
    { defaultValue: [] },
  );
  private readonly contextIds = computed(() =>
    contextSensorIds(this.sensorList.value()),
  );
  private readonly historyA = httpResource<HistoryResponse>(() =>
    this.windowRequest(this.sessionA()),
  );
  private readonly historyB = httpResource<HistoryResponse>(() =>
    this.windowRequest(this.sessionB()),
  );
  protected readonly hardware = computed(() => {
    const a = seriesAverages(
      this.historyA.hasValue() ? this.historyA.value() : undefined,
    );
    const b = new Map(
      seriesAverages(
        this.historyB.hasValue() ? this.historyB.value() : undefined,
      ).map((s) => [s.id, s]),
    );
    return a.map((s) => {
      const vb = b.get(s.id)?.avg ?? null;
      return {
        ...s,
        a: s.avg,
        b: vb,
        delta: s.avg !== null && vb !== null ? vb - s.avg : null,
      };
    });
  });

  protected pick(which: "a" | "b", id: number): void {
    void this.router.navigate([], {
      queryParams: { [which]: id },
      queryParamsHandling: "merge",
    });
  }

  private windowRequest(s: FpsSession | undefined) {
    const ids = this.contextIds();
    if (!s || s.endedAt === null || ids.length === 0) return undefined;
    return contextRequest(ids, s.startedAt, s.endedAt);
  }
}
