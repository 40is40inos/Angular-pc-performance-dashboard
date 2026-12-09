import { Directive, effect, inject } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { MatInput } from "@angular/material/input";

/**
 * Workaround: MatInput (Material 22.3) only refreshes its error state for classic forms, so with
 * Signal Forms `<mat-error>` and `aria-invalid` never update. This re-checks it whenever the bound
 * field's validity or touched state changes. Usage: `<input matInput [formField]="f.x" appFieldErrors>`.
 * Remove once Material does it itself.
 */
@Directive({ selector: "[appFieldErrors]" })
export class MatInputSignalErrors {
  private readonly input = inject(MatInput, { self: true });
  private readonly formField = inject(FormField, { self: true });

  constructor() {
    effect(() => {
      const state = this.formField.field()();
      state.invalid();
      state.touched();
      this.input.updateErrorState();
    });
  }
}
