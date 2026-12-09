import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { DEFAULT_SETTINGS, type Settings } from "@pc-dash/shared";
import { Subject } from "rxjs";
import { TelemetrySource } from "../../core/telemetry/telemetry-source";
import type { SourceEvent } from "../../core/telemetry/telemetry.reducer";
import SettingsPage from "./settings-page";

describe("SettingsPage", () => {
  let events: Subject<SourceEvent>;

  beforeEach(() => {
    events = new Subject();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: TelemetrySource, useValue: { connect: () => events } },
      ],
    });
  });

  /** Opens the stream so the settings load, and answers with `stored`. */
  async function render(stored: Settings) {
    const http = TestBed.inject(HttpTestingController);
    const page = TestBed.createComponent(SettingsPage);
    events.next({ type: "connection", state: "open" });
    events.next({ type: "snapshot", status: "live", ts: 1, readings: [] });
    TestBed.tick();
    http.expectOne("/api/settings").flush(stored);
    await page.whenStable();
    return { page, http, el: page.nativeElement as HTMLElement };
  }

  const input = (el: HTMLElement, label: string) =>
    [...el.querySelectorAll("mat-form-field")]
      .find((f) => f.textContent.includes(label))
      ?.querySelector("input") as HTMLInputElement;

  function setValue(field: HTMLInputElement, value: string) {
    field.value = value;
    field.dispatchEvent(new Event("input"));
  }

  it("shows the saved settings and saves edits", async () => {
    const { page, el, http } = await render({
      ...DEFAULT_SETTINGS,
      pinnedTiles: ["gpuTemp"],
      pollMs: 2000,
    });
    expect(input(el, "Poll interval").value).toBe("2000");
    const tiles = [...el.querySelectorAll(".tile mat-checkbox")];
    expect(tiles[0].textContent).toContain("GPU temp");

    // Move the second tile (first hidden one) up, then save.
    el.querySelectorAll<HTMLButtonElement>(".tile button")[2].click();
    setValue(input(el, "Monitor refresh rate"), "144");
    el.querySelector("form")?.dispatchEvent(new Event("submit"));
    const put = http.expectOne("/api/settings");
    expect(put.request.method).toBe("PUT");
    const body = put.request.body as Settings;
    expect(body.refreshHz).toBe(144);
    expect(body.pinnedTiles).toEqual(["gpuTemp"]); // the moved tile is still hidden
    put.flush(body);
    await page.whenStable();
    expect(el.textContent).toContain("Saved.");
  });

  it("blocks saving when crit is not above warn or a number is out of range", async () => {
    const { page, el, http } = await render(DEFAULT_SETTINGS);
    const fieldset = [...el.querySelectorAll("fieldset")].find((f) =>
      f.textContent.includes("GPU temp"),
    ) as HTMLElement;
    setValue(input(fieldset, "Warn"), "95");
    setValue(input(el, "Poll interval"), "10");
    el.querySelector("form")?.dispatchEvent(new Event("submit"));
    await page.whenStable();
    http.expectNone("/api/settings");
    expect(fieldset.textContent).toContain("Must be above warn.");
    expect(el.textContent).toContain("250–10000 ms.");
  });
});
