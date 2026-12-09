import { DatePipe } from "@angular/common";
import { httpResource } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from "@angular/core";
import {
  form,
  FormField,
  FormRoot,
  pattern,
  required,
} from "@angular/forms/signals";
import { MatButtonModule } from "@angular/material/button";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatInputModule } from "@angular/material/input";
import { MatTableModule } from "@angular/material/table";
import { RouterLink } from "@angular/router";
import { type FpsSession, PROCESS_NAME } from "@pc-dash/shared";
import { DEMO_MODE } from "../../core/demo/demo-mode";
import { errorMessage, SessionsApi } from "../../core/sessions/sessions-api";
import { TelemetryService } from "../../core/telemetry/telemetry.service";
import { MatInputSignalErrors } from "../../shared/ui/mat-input-signal-errors";
import { formatDuration, formatStat } from "./format";

/** Start/stop a PresentMon recording, watch its live FPS, and list past sessions. */
@Component({
  selector: "app-sessions-page",
  imports: [
    DatePipe,
    FormField,
    FormRoot,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatInputSignalErrors,
    MatTableModule,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./sessions-page.html",
  styleUrl: "./sessions-page.scss",
})
export default class SessionsPage {
  private readonly api = inject(SessionsApi);
  private readonly telemetry = inject(TelemetryService);
  protected readonly demo = inject(DEMO_MODE);

  protected readonly recorder = this.telemetry.recorder;
  protected readonly liveFps = computed(() => this.telemetry.liveFps()?.fps);
  protected readonly recording = computed(
    () => this.recorder()?.state === "recording",
  );

  /** Error from our last start/stop request, else the one the agent reports (e.g. lost rights). */
  private readonly requestError = signal<string | null>(null);
  protected readonly error = computed(
    () => this.requestError() ?? this.recorder()?.error ?? null,
  );
  protected readonly stopping = signal(false);

  /** Signal Forms: the model is a plain signal, the schema adds validation, `[formField]` binds the input. */
  private readonly model = signal({ process: "" });
  protected readonly startForm = form(
    this.model,
    (path) => {
      required(path.process, { message: "Enter the game's executable name." });
      pattern(path.process, PROCESS_NAME, {
        message: "Use the .exe file name, e.g. cs2.exe.",
      });
    },
    {
      submission: {
        action: async (field) => {
          this.requestError.set(null);
          try {
            await this.api.start(field.process().value().trim());
          } catch (err) {
            this.requestError.set(errorMessage(err));
          }
          return undefined;
        },
      },
    },
  );

  /**
   * Past sessions. The request reads the recorder state, so the list refetches when a recording
   * starts or ends, also when the game exits on its own.
   */
  private readonly recorderKey = computed(
    () => `${this.recorder()?.state}:${this.recorder()?.session?.id}`,
  );
  protected readonly sessions = httpResource<FpsSession[]>(
    () => {
      this.recorderKey();
      return { url: "/api/sessions" };
    },
    { defaultValue: [] },
  );

  protected readonly columns = [
    "startedAt",
    "process",
    "duration",
    "avgFps",
    "p1Low",
    "p01Low",
    "tag",
  ];
  protected readonly rows = computed(() =>
    this.sessions.value().map((s) => ({
      ...s,
      duration: formatDuration(s),
      avg: formatStat(s.avgFps),
      low1: formatStat(s.p1Low),
      low01: formatStat(s.p01Low),
    })),
  );

  /** The two newest finished sessions: older as A (baseline), newer as B. */
  protected readonly compareLink = computed(() => {
    const [newer, older] = this.sessions
      .value()
      .filter((s) => s.endedAt !== null);
    return newer && older ? { a: older.id, b: newer.id } : null;
  });

  protected async stop(): Promise<void> {
    this.requestError.set(null);
    this.stopping.set(true);
    try {
      await this.api.stop();
    } catch (err) {
      this.requestError.set(errorMessage(err));
    } finally {
      this.stopping.set(false);
    }
  }
}
