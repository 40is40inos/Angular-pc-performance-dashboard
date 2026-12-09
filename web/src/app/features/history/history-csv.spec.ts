import type { HistoryResponse } from "@pc-dash/shared";
import { historyToCsv } from "./history-csv";

describe("historyToCsv", () => {
  it("aligns series by timestamp and quotes names with commas", () => {
    const res: HistoryResponse = {
      from: 0,
      to: 2000,
      stepMs: 1000,
      series: [
        {
          id: "a",
          hardware: "CPU",
          name: "Package",
          type: "temperature",
          unit: "°C",
          points: [
            [0, 50],
            [1000, 51],
          ],
        },
        {
          id: "b",
          hardware: "GPU, NVIDIA",
          name: "Core",
          type: "clock",
          unit: "MHz",
          points: [[1000, 2700]],
        },
      ],
    };
    expect(historyToCsv(res).split("\n")).toEqual([
      'time,CPU Package (°C),"GPU, NVIDIA Core (MHz)"',
      "1970-01-01T00:00:00.000Z,50,",
      "1970-01-01T00:00:01.000Z,51,2700",
      "",
    ]);
  });
});
