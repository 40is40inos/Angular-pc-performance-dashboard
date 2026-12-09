import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PresentMonParser, parsePresentMonCsv } from "./presentmon";

const read = (name: string) =>
  readFileSync(new URL(`../../fixtures/${name}`, import.meta.url), "utf8");

describe("PresentMonParser", () => {
  it.each([
    ["v1 (MsBetweenPresents)", "presentmon-sample-v1.synthetic.csv"],
    ["v2 (FrameTime)", "presentmon-sample-v2.synthetic.csv"],
  ])("parses the %s fixture", (_name, file) => {
    const frames = parsePresentMonCsv(read(file));
    expect(frames.length).toBeGreaterThan(5000);
    expect(frames[0]).toMatchObject({
      process: "cs2.exe",
      swapChain: "0x000001F2A3C4D010",
    });
    expect(frames.every((f) => f.frametimeMs > 0)).toBe(true);
    // Time is the running sum of frame times, starting at the first frame.
    expect(frames[0].tMs).toBe(frames[0].frametimeMs);
    const last = frames.at(-1);
    const sum = frames.reduce((a, f) => a + f.frametimeMs, 0);
    expect(last?.tMs).toBeCloseTo(sum, 6);
    expect(sum).toBeGreaterThan(19_000);
  });

  it("handles chunks split mid-line and CRLF", () => {
    const csv =
      "Application,ProcessID,SwapChainAddress,MsBetweenPresents\r\ngame.exe,1,0xA,4.0\r\ngame.exe,1,0xA,6.5\r\n";
    const parser = new PresentMonParser();
    const frames = [
      ...parser.push(csv.slice(0, 70)),
      ...parser.push(csv.slice(70)),
      ...parser.end(),
    ];
    expect(frames.map((f) => f.frametimeMs)).toEqual([4, 6.5]);
    expect(frames.map((f) => f.tMs)).toEqual([4, 10.5]);
  });

  it("ignores lines before the header, NA values and junk", () => {
    const csv = [
      "Started recording",
      "Application,ProcessID,SwapChainAddress,MsBetweenPresents",
      "game.exe,1,0xA,NA",
      "game.exe,1,0xA,abc",
      "game.exe,1,0xA,-1",
      "game.exe,1,0xA,5",
      "short,row",
    ].join("\n");
    expect(parsePresentMonCsv(csv).map((f) => f.frametimeMs)).toEqual([5]);
  });

  it("prefers FrameTime when both columns exist", () => {
    const csv =
      "Application,ProcessID,SwapChainAddress,MsBetweenPresents,FrameTime\ng,1,0xA,9,4\n";
    expect(parsePresentMonCsv(csv)[0].frametimeMs).toBe(4);
  });

  it("keeps a separate timeline per swap chain", () => {
    const csv =
      "Application,ProcessID,SwapChainAddress,MsBetweenPresents\ng,1,0xA,4\ng,1,0xB,16\ng,1,0xA,4\n";
    expect(parsePresentMonCsv(csv).map((f) => f.tMs)).toEqual([4, 16, 8]);
  });

  it("yields nothing without a frame time column", () => {
    expect(parsePresentMonCsv("Application,ProcessID\ng,1\n")).toEqual([]);
  });

  const real = new URL("../../fixtures/presentmon-sample.csv", import.meta.url);
  it.runIf(existsSync(real))("parses the real capture", () => {
    expect(
      parsePresentMonCsv(readFileSync(real, "utf8")).length,
    ).toBeGreaterThan(100);
  });
});
