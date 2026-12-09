import { formatDuration, formatStat } from "./format";

describe("session formatting", () => {
  it("formats durations and open sessions", () => {
    expect(formatDuration({ startedAt: 0, endedAt: 20_400 })).toBe("20s");
    expect(formatDuration({ startedAt: 0, endedAt: 65_000 })).toBe("1m 05s");
    expect(formatDuration({ startedAt: 0, endedAt: null })).toBe("recording");
  });

  it("formats missing stats as a dash", () => {
    expect(formatStat(null)).toBe("—");
    expect(formatStat(143.6)).toBe("144");
  });
});
