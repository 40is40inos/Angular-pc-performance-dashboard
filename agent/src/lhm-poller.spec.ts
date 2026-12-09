import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { LhmPoller, type FetchJson } from "./lhm-poller";

const tree: unknown = JSON.parse(
  readFileSync(
    new URL("../../fixtures/lhm-sample.synthetic.json", import.meta.url),
    "utf8",
  ),
);
const log = { info: vi.fn(), warn: vi.fn() };

const poller = (fetchJson: FetchJson) =>
  new LhmPoller({
    url: "http://lhm",
    intervalMs: 1000,
    maxBackoffMs: 8000,
    timeoutMs: 100,
    log,
    fetchJson,
    now: () => 5,
  });

describe("LhmPoller", () => {
  it("goes live and emits a snapshot on success", async () => {
    const p = poller(async () => tree);
    const seen = vi.fn();
    p.onSnapshot(seen);
    const event = await p.pollOnce();
    expect(event.status).toBe("live");
    expect(event.readings.length).toBeGreaterThan(50);
    expect(p.lastPollTs).toBe(5);
    expect(seen).toHaveBeenCalledWith(event);
    expect(p.nextDelayMs()).toBe(1000);
  });

  it("marks stale, keeps last readings and backs off exponentially without throwing", async () => {
    let fail = false;
    const p = poller(async () => {
      if (fail) throw new Error("ECONNREFUSED");
      return tree;
    });
    await p.pollOnce();
    const count = p.readings.length;
    fail = true;

    const delays: number[] = [];
    for (let i = 0; i < 5; i++) {
      const event = await p.pollOnce();
      expect(event.status).toBe("stale");
      delays.push(p.nextDelayMs());
    }
    expect(delays).toEqual([2000, 4000, 8000, 8000, 8000]);
    expect(p.readings).toHaveLength(count);
    expect(p.lastError).toBe("ECONNREFUSED");

    fail = false;
    expect((await p.pollOnce()).status).toBe("live");
    expect(p.nextDelayMs()).toBe(1000);
  });

  it("treats an empty or malformed tree as a failure", async () => {
    const p = poller(async () => ({ nonsense: true }));
    expect((await p.pollOnce()).status).toBe("stale");
    expect(p.lastError).toMatch(/no sensors/);
  });
});
