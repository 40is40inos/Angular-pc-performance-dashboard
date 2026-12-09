import { flattenLhm, type LhmNode } from "@pc-dash/shared";
import fixture from "../../../../../fixtures/lhm-sample.synthetic.json";
import { demoReadings } from "./demo-data";

const base = flattenLhm(fixture as LhmNode, 0);

describe("demoReadings", () => {
  it("keeps ids, stamps the time and stays near the fixture value", () => {
    const out = demoReadings(base, 12_345, () => 0.5);
    expect(out.map((r) => r.id)).toEqual(base.map((r) => r.id));
    out.forEach((r, i) => {
      expect(r.ts).toBe(12_345);
      const original = base[i].value;
      if (original === null) expect(r.value).toBeNull();
      else
        expect(Math.abs((r.value ?? 0) - original)).toBeLessThanOrEqual(
          Math.abs(original) * 0.31,
        );
    });
  });

  it("never pushes a percentage above 100", () => {
    for (let t = 0; t < 60_000; t += 1000) {
      for (const r of demoReadings(base, t))
        if (r.unit === "%") expect(r.value ?? 0).toBeLessThanOrEqual(100);
    }
  });
});
