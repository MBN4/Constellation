import { describe, expect, it } from "vitest";
import { checkRateLimit, hashPasscode, verifyPasscodeHash } from "./security.js";

describe("passcode hashing", () => {
  it("verifies the right passcode and rejects others", () => {
    const { salt, hash } = hashPasscode("correct horse");
    expect(hash).toHaveLength(128);
    expect(salt).toHaveLength(32);
    expect(verifyPasscodeHash("correct horse", salt, hash)).toBe(true);
    expect(verifyPasscodeHash("wrong horse", salt, hash)).toBe(false);
    expect(verifyPasscodeHash("", salt, hash)).toBe(false);
  });

  it("uses a fresh salt for every hash", () => {
    const a = hashPasscode("same passcode");
    const b = hashPasscode("same passcode");
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
    expect(verifyPasscodeHash("same passcode", b.salt, b.hash)).toBe(true);
  });
});

describe("API rate limit window", () => {
  it("counts down within a window and resets after it", () => {
    const buckets = new Map();
    const t0 = 1_000_000;
    expect(checkRateLimit(buckets, "a", 2, t0)).toMatchObject({ allowed: true, remaining: 1 });
    expect(checkRateLimit(buckets, "a", 2, t0 + 10)).toMatchObject({ allowed: true, remaining: 0 });
    const blocked = checkRateLimit(buckets, "a", 2, t0 + 20);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBe(60);
    expect(checkRateLimit(buckets, "a", 2, t0 + 60_001)).toMatchObject({ allowed: true, remaining: 1 });
  });

  it("keeps clients separate and allows disabling the limit", () => {
    const buckets = new Map();
    const t0 = 2_000_000;
    checkRateLimit(buckets, "a", 1, t0);
    expect(checkRateLimit(buckets, "a", 1, t0).allowed).toBe(false);
    expect(checkRateLimit(buckets, "b", 1, t0).allowed).toBe(true);
    expect(checkRateLimit(buckets, "a", 0, t0).allowed).toBe(true);
  });
});
