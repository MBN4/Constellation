import { describe, expect, it } from "vitest";
import { nextPacificMidnight, nextUtcMidnight, windowForMs } from "./limits.js";

describe("nextUtcMidnight", () => {
  it("returns the following UTC day boundary", () => {
    const now = Date.UTC(2026, 4, 3, 18, 30);
    const reset = nextUtcMidnight(now);
    expect(reset).toBe(Date.UTC(2026, 4, 4, 0, 0));
    expect(reset).toBeGreaterThan(now);
  });

  it("rolls over months and years", () => {
    expect(nextUtcMidnight(Date.UTC(2026, 11, 31, 23, 59))).toBe(Date.UTC(2027, 0, 1));
  });
});

describe("nextPacificMidnight", () => {
  it("is always in the future and within 25 hours", () => {
    const now = Date.UTC(2026, 4, 3, 18, 30);
    const reset = nextPacificMidnight(now);
    expect(reset).toBeGreaterThan(now);
    expect(reset - now).toBeLessThanOrEqual(25 * 3_600_000);
  });
});

describe("windowForMs", () => {
  it("labels short, medium and long cooldowns", () => {
    expect(windowForMs(30_000)).toBe("minute");
    expect(windowForMs(90_000)).toBe("minute");
    expect(windowForMs(30 * 60_000)).toBe("hour");
    expect(windowForMs(12 * 3_600_000)).toBe("day");
    expect(windowForMs(30 * 86_400_000)).toBe("unknown");
  });
});
