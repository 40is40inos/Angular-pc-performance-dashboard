import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from "@angular/core";
import { TelemetryService } from "../../core/telemetry/telemetry.service";

const LABELS = {
  live: "Live",
  stale: "LHM unreachable",
  down: "Agent offline",
} as const;

/** Toolbar badge: connection state plus how old the newest data is. */
@Component({
  selector: "app-connection-status",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { "[class]": "connection()" },
  template: `
    <span class="dot" aria-hidden="true"></span>
    <!-- Only the state is a live region; the ticking age would be announced every second. -->
    <span role="status">{{ label() }}</span>
    @if (age(); as age) {
      <span class="age">· updated {{ age }}</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font: var(--mat-sys-label-large);
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--status-color);
    }
    :host(.live) {
      --status-color: #4caf50;
    }
    :host(.stale) {
      --status-color: #ffb300;
    }
    :host(.down) {
      --status-color: #ef5350;
    }
    .age {
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class ConnectionStatus {
  private readonly telemetry = inject(TelemetryService);
  private readonly now = signal(Date.now());

  protected readonly connection = this.telemetry.connection;
  protected readonly label = computed(() =>
    this.connection() === "down" && this.telemetry.lastUpdate() === null
      ? "Connecting…"
      : LABELS[this.connection()],
  );
  /** Only shown when data is old enough to matter. */
  protected readonly age = computed(() => {
    const last = this.telemetry.lastUpdate();
    if (last === null) return null;
    const seconds = Math.round((this.now() - last) / 1000);
    return seconds >= 3 ? `${seconds}s ago` : null;
  });

  constructor() {
    // A ticking clock for the "updated Xs ago" text; DestroyRef stops it with the component.
    const id = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }
}
