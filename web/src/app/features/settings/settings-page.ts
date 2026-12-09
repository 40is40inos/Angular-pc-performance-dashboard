import {
  CdkDrag,
  type CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
  moveItemInArray,
} from "@angular/cdk/drag-drop";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from "@angular/core";
import {
  applyEach,
  form,
  FormField,
  FormRoot,
  max,
  min,
  required,
  validate,
} from "@angular/forms/signals";
import { MatButtonModule } from "@angular/material/button";
import { MatCheckboxModule } from "@angular/material/checkbox";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatInputModule } from "@angular/material/input";
import { DEFAULT_SETTINGS, SETTINGS_LIMITS } from "@pc-dash/shared";
import { errorMessage } from "../../core/sessions/sessions-api";
import { SettingsService } from "../../core/settings/settings.service";
import { MatInputSignalErrors } from "../../shared/ui/mat-input-signal-errors";
import { fromModel, type SettingsModel, toModel } from "./settings-model";

const { pollMs, retentionDays, refreshHz } = SETTINGS_LIMITS;

/** Edits a copy of the saved settings; nothing changes until Save. */
@Component({
  selector: "app-settings-page",
  imports: [
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    FormField,
    FormRoot,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatInputSignalErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./settings-page.html",
  styleUrl: "./settings-page.scss",
})
export default class SettingsPage {
  private readonly service = inject(SettingsService);
  protected readonly loaded = this.service.loaded;
  protected readonly limits = SETTINGS_LIMITS;

  /** Editable copy: resets to the saved values whenever they (re)load or are saved. */
  private readonly model = linkedSignal<SettingsModel>(() =>
    toModel(this.service.settings()),
  );
  protected readonly saved = signal(false);
  protected readonly saveError = signal<string | null>(null);

  protected readonly settingsForm = form(
    this.model,
    (path) => {
      required(path.pollMs);
      min(path.pollMs, pollMs.min);
      max(path.pollMs, pollMs.max);
      required(path.retentionDays);
      min(path.retentionDays, retentionDays.min);
      max(path.retentionDays, retentionDays.max);
      required(path.refreshHz);
      min(path.refreshHz, refreshHz.min);
      max(path.refreshHz, refreshHz.max);
      applyEach(path.thresholds, (row) => {
        required(row.warn);
        required(row.crit);
        // Cross-field rule: reads the sibling value through valueOf().
        validate(row.crit, ({ value, valueOf }) =>
          value() > valueOf(row.warn)
            ? undefined
            : { kind: "order", message: "Must be above warn." },
        );
      });
    },
    {
      submission: {
        action: async (field) => {
          this.saved.set(false);
          this.saveError.set(null);
          try {
            await this.service.save(fromModel(field().value()));
            this.saved.set(true);
          } catch (err) {
            this.saveError.set(errorMessage(err));
          }
          return undefined;
        },
      },
    },
  );

  protected readonly shownCount = computed(
    () => this.model().tiles.filter((t) => t.shown).length,
  );

  protected drop(event: CdkDragDrop<unknown>): void {
    this.move(event.previousIndex, event.currentIndex);
  }

  /** Keyboard alternative to dragging. */
  protected move(from: number, to: number): void {
    if (to < 0 || to >= this.model().tiles.length) return;
    this.model.update((m) => {
      const tiles = [...m.tiles];
      moveItemInArray(tiles, from, to);
      return { ...m, tiles };
    });
    this.saved.set(false);
  }

  protected resetToDefaults(): void {
    this.model.set(toModel(DEFAULT_SETTINGS));
    this.saved.set(false);
  }
}
