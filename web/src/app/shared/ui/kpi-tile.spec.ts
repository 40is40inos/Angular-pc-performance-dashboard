import { TestBed } from "@angular/core/testing";
import type { Kpi } from "../../core/telemetry/kpis";
import { KpiTile } from "./kpi-tile";

const kpi = (patch: Partial<Kpi> = {}): Kpi => ({
  key: "cpuPackageTemp",
  label: "CPU package",
  value: 71.4,
  unit: "°C",
  decimals: 0,
  level: "ok",
  sensorIds: ["/intelcpu/0/temperature/0"],
  ...patch,
});

function render(value: Kpi) {
  const fixture = TestBed.createComponent(KpiTile);
  fixture.componentRef.setInput("kpi", value);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe("KpiTile", () => {
  it("shows label, rounded value and unit", () => {
    const el = render(kpi());
    expect(el.textContent).toContain("CPU package");
    expect(el.querySelector(".value")?.textContent?.replace(/\s+/g, "")).toBe(
      "71°C",
    );
  });

  it("states the level in text, not only colour", () => {
    const el = render(kpi({ value: 95, level: "crit" }));
    expect(el.classList).toContain("level-crit");
    expect(el.querySelector(".level")?.textContent).toBe("Hot");
  });

  it("shows a dash and explains a missing sensor", () => {
    const el = render(kpi({ value: null, level: "none", sensorIds: [] }));
    expect(el.querySelector(".value")?.textContent?.trim()).toBe("—");
    expect(el.getAttribute("title")).toBe("No matching sensor found");
    expect(el.querySelector(".level")).toBeNull();
  });
});
