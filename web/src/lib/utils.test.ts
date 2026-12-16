import { describe, expect, it } from "vitest";
import { cn, formatCountdown, formatTokens, isTypingTarget, resetClock, truncate } from "./utils";

describe("formatTokens", () => {
  it("uses compact k and M suffixes", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(999)).toBe("999");
    expect(formatTokens(1_200)).toBe("1k");
    expect(formatTokens(32_768)).toBe("33k");
    expect(formatTokens(1_048_576)).toBe("1M");
    expect(formatTokens(10_500_000)).toBe("11M");
    expect(formatTokens(Number.NaN)).toBe("—");
  });
});

describe("formatCountdown", () => {
  it("switches units as the deadline approaches", () => {
    expect(formatCountdown(0)).toBe("now");
    expect(formatCountdown(-5_000)).toBe("now");
    expect(formatCountdown(9_000)).toBe("9s");
    expect(formatCountdown(65_000)).toBe("1m 05s");
    expect(formatCountdown(3_725_000)).toBe("1h 02m");
    expect(formatCountdown(90_000_000)).toBe("1d 1h");
  });
});

describe("resetClock", () => {
  it("handles deadlines in the past", () => {
    expect(resetClock(1_000, 2_000)).toBe("resetting…");
  });

  it("prints a time for later today", () => {
    const now = new Date(2026, 4, 3, 9, 0).getTime();
    const later = new Date(2026, 4, 3, 14, 30).getTime();
    expect(resetClock(later, now)).toMatch(/\d/);
  });
});

describe("small helpers", () => {
  it("joins class names and drops falsy parts", () => {
    expect(cn("a", false, null, undefined, "b")).toBe("a b");
  });

  it("truncates with an ellipsis only when needed", () => {
    expect(truncate("short", 10)).toBe("short");
    expect(truncate("abcdefghij", 5)).toBe("abcd…");
  });

  it("detects typing targets", () => {
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: "DIV" } as unknown as EventTarget)).toBe(false);
  });
});
