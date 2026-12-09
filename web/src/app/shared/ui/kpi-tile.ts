import { DecimalPipe } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import type { Kpi } from "../../core/telemetry/kpis";

const LEVEL_TEXT = {
  ok: "Normal",
  warn: "Warm",
  crit: "Hot",
  none: "",
} as const;

/** One metric tile. The level is shown by colour and by text, so it doesn't rely on colour alone. */
@Component({
  selector: "app-kpi-tile",
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: "group",
    "[class]": '"level-" + kpi().level',
    "[attr.aria-label]": "kpi().label",
    "[attr.title]":
      'kpi().sensorIds.length ? kpi().sensorIds.join(", ") : "No matching sensor found"',
  },
  template: `
    <span class="label">{{ kpi().label }}</span>
    <span class="value">
      @if (kpi().value === null) {
        —
      } @else {
        {{ kpi().value | number: format()
        }}<span class="unit">{{ kpi().unit }}</span>
      }
    </span>
    @if (levelText()) {
      <span class="level">{{ levelText() }}</span>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 4px;
      padding: 12px 16px;
      border-radius: var(--mat-sys-corner-medium);
      background: var(--mat-sys-surface-container);
      border-left: 4px solid var(--tile-accent, var(--mat-sys-outline-variant));
    }
    :host(.level-ok) {
      --tile-accent: #4caf50;
    }
    :host(.level-warn) {
      --tile-accent: #ffb300;
    }
    :host(.level-crit) {
      --tile-accent: #ef5350;
      background: color-mix(
        in srgb,
        #ef5350 15%,
        var(--mat-sys-surface-container)
      );
    }
    .label {
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
    }
    .value {
      font: var(--mat-sys-headline-medium);
      font-variant-numeric: tabular-nums;
    }
    .unit {
      font: var(--mat-sys-title-medium);
      margin-left: 4px;
      color: var(--mat-sys-on-surface-variant);
    }
    .level {
      font: var(--mat-sys-label-medium);
      color: var(--tile-accent);
    }
  `,
})
export class KpiTile {
  readonly kpi = input.required<Kpi>();

  protected readonly format = computed(
    () => `1.${this.kpi().decimals}-${this.kpi().decimals}`,
  );
  protected readonly levelText = computed(() => LEVEL_TEXT[this.kpi().level]);
}
