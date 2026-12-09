import { detectDemoMode } from "./demo-mode";

const memoryStorage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

describe("detectDemoMode", () => {
  it("is off by default", () => {
    expect(detectDemoMode("", memoryStorage())).toBe(false);
  });

  it("turns on with ?demo=1 and stays on for the session", () => {
    const storage = memoryStorage();
    expect(detectDemoMode("?demo=1", storage)).toBe(true);
    expect(detectDemoMode("", storage)).toBe(true);
    expect(detectDemoMode("?demo=0", storage)).toBe(false);
    expect(detectDemoMode("", storage)).toBe(false);
  });
});
