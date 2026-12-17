import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { NextFunction, Request, Response } from "express";
import { config } from "./env.js";

const SECURITY_FILE = () => path.join(config.dataDir, "security.json");
const SESSION_COOKIE = "constellation_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 60_000;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;

interface SecurityRecord {
  enabled: boolean;
  salt?: string;
  hash?: string;
  rateLimitPerMinute: number;
  updatedAt: number;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

interface LoginBucket {
  failures: number[];
  blockedUntil: number;
}

const sessions = new Map<string, number>();
const rateBuckets = new Map<string, RateBucket>();
const loginBuckets = new Map<string, LoginBucket>();

function defaultRateLimit(): number {
  const parsed = Number(process.env.RATE_LIMIT_PER_MINUTE ?? 600);
  if (!Number.isFinite(parsed)) return 600;
  return clampRateLimit(parsed);
}

function clampRateLimit(value: number): number {
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded) || rounded <= 0) return 0;
  return Math.max(30, Math.min(100_000, rounded));
}

function seedRecord(): SecurityRecord {
  return { enabled: false, rateLimitPerMinute: defaultRateLimit(), updatedAt: Date.now() };
}

function readRecord(): SecurityRecord {
  try {
    const raw = fs.readFileSync(SECURITY_FILE(), "utf8");
    const parsed = JSON.parse(raw) as Partial<SecurityRecord>;
    return {
      enabled: Boolean(parsed.enabled && parsed.salt && parsed.hash),
      salt: typeof parsed.salt === "string" ? parsed.salt : undefined,
      hash: typeof parsed.hash === "string" ? parsed.hash : undefined,
      rateLimitPerMinute:
        typeof parsed.rateLimitPerMinute === "number"
          ? clampRateLimit(parsed.rateLimitPerMinute)
          : defaultRateLimit(),
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return seedRecord();
  }
}

function writeRecord(record: SecurityRecord): void {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(SECURITY_FILE(), JSON.stringify(record, null, 2), { mode: 0o600 });
  try {
    fs.chmodSync(SECURITY_FILE(), 0o600);
  } catch {
    /* best effort on filesystems without chmod */
  }
}

export function hashPasscode(passcode: string, salt = crypto.randomBytes(16).toString("hex")): {
  salt: string;
  hash: string;
} {
  const hash = crypto.scryptSync(passcode, salt, 64).toString("hex");
  return { salt, hash };
}

export function verifyPasscodeHash(passcode: string, salt: string, hash: string): boolean {
  try {
    const actual = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(hash, "hex");
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) result[key] = decodeURIComponent(value);
  }
  return result;
}

function clientIp(req: Request): string {
  return req.socket?.remoteAddress ?? req.ip ?? "local";
}

function isSessionValid(req: Request): boolean {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) return false;
  const expires = sessions.get(token);
  if (!expires) return false;
  if (expires <= Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function createSession(res: Response): void {
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, Date.now() + SESSION_TTL_MS);
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  );
}

function clearSession(req: Request, res: Response): void {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) sessions.delete(token);
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
}

function recordUnlocked(record: SecurityRecord, req: Request): boolean {
  if (!record.enabled) return true;
  return isSessionValid(req);
}

/** Pure window check, exported for tests. */
export function checkRateLimit(
  buckets: Map<string, RateBucket>,
  ip: string,
  limit: number,
  now = Date.now(),
): { allowed: boolean; remaining: number; retryAfter: number; resetAt: number } {
  if (limit <= 0) return { allowed: true, remaining: 0, retryAfter: 0, resetAt: now };
  let bucket = buckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + RATE_WINDOW_MS };
    buckets.set(ip, bucket);
    if (buckets.size > 2000) {
      for (const [key, value] of buckets) {
        if (value.resetAt <= now) buckets.delete(key);
      }
    }
  }
  if (bucket.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      resetAt: bucket.resetAt,
    };
  }
  bucket.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.count),
    retryAfter: 0,
    resetAt: bucket.resetAt,
  };
}

function securityPath(originalUrl?: string, url?: string): string {
  const raw = (originalUrl || url || "/").split("?")[0];
  return raw.replace(/^\/api(?=\/|$)/, "");
}

/**
 * Express middleware for /api: enforces the per-IP request budget and the
 * optional passcode session. Security setup/status routes and /health stay
 * reachable while locked so the client can unlock or show liveness.
 */
export function securityGate(req: Request, res: Response, next: NextFunction): void {
  const record = readRecord();
  const ip = clientIp(req);
  const limit = checkRateLimit(rateBuckets, ip, record.rateLimitPerMinute);
  if (record.rateLimitPerMinute > 0) {
    res.setHeader("X-RateLimit-Limit", String(record.rateLimitPerMinute));
    res.setHeader("X-RateLimit-Remaining", String(limit.remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(limit.resetAt / 1000)));
  }
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    res.status(429).json({
      error: `Too many requests — try again in ${limit.retryAfter}s.`,
      code: "RATE_LIMITED",
    });
    return;
  }

  const routePath = securityPath(req.originalUrl, req.url);
  if (routePath === "/health" || routePath.startsWith("/security/")) {
    next();
    return;
  }
  if (record.enabled && !isSessionValid(req)) {
    res.status(401).json({ error: "Locked — enter the passcode to continue.", code: "LOCKED" });
    return;
  }
  next();
}

export function handleSecurityStatus(req: Request, res: Response): void {
  const record = readRecord();
  res.json({
    enabled: record.enabled,
    unlocked: recordUnlocked(record, req),
    rateLimitPerMinute: record.rateLimitPerMinute,
    sessionHours: SESSION_TTL_MS / 3_600_000,
  });
}

export function handleSecuritySetup(req: Request, res: Response): void {
  const record = readRecord();
  const passcode = String((req.body as { passcode?: unknown })?.passcode ?? "");
  const current = String((req.body as { current?: unknown })?.current ?? "");
  if (passcode.length < 4 || passcode.length > 128) {
    res.status(400).json({ error: "Use a passcode between 4 and 128 characters." });
    return;
  }
  if (record.enabled) {
    const allowed =
      isSessionValid(req) || (Boolean(current) && verifyPasscodeHash(current, record.salt ?? "", record.hash ?? ""));
    if (!allowed) {
      res.status(401).json({ error: "Unlock first or enter the current passcode.", code: "LOCKED" });
      return;
    }
  }
  const hashed = hashPasscode(passcode);
  writeRecord({
    enabled: true,
    salt: hashed.salt,
    hash: hashed.hash,
    rateLimitPerMinute: record.rateLimitPerMinute,
    updatedAt: Date.now(),
  });
  sessions.clear();
  createSession(res);
  res.json({ enabled: true, unlocked: true, rateLimitPerMinute: record.rateLimitPerMinute });
}

export function handleSecurityUnlock(req: Request, res: Response): void {
  const ip = clientIp(req);
  const now = Date.now();
  const bucket = loginBuckets.get(ip) ?? { failures: [], blockedUntil: 0 };
  if (bucket.blockedUntil > now) {
    const retryAfter = Math.ceil((bucket.blockedUntil - now) / 1000);
    res.setHeader("Retry-After", String(retryAfter));
    res.status(429).json({
      error: `Too many incorrect passcodes — try again in ${retryAfter}s.`,
      code: "LOGIN_LOCKED",
    });
    return;
  }
  const record = readRecord();
  if (!record.enabled) {
    res.json({ unlocked: true, enabled: false });
    return;
  }
  const passcode = String((req.body as { passcode?: unknown })?.passcode ?? "");
  if (!verifyPasscodeHash(passcode, record.salt ?? "", record.hash ?? "")) {
    const failures = [...bucket.failures.filter((at) => now - at < LOGIN_WINDOW_MS), now];
    const blockedUntil = failures.length >= LOGIN_MAX_FAILURES ? now + LOGIN_WINDOW_MS : 0;
    loginBuckets.set(ip, { failures, blockedUntil });
    const attemptsLeft = Math.max(0, LOGIN_MAX_FAILURES - failures.length);
    res.status(401).json({
      error:
        attemptsLeft > 0
          ? `Incorrect passcode — ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left.`
          : "Incorrect passcode — locked for 5 minutes.",
      code: "BAD_PASSCODE",
      attemptsLeft,
    });
    return;
  }
  loginBuckets.delete(ip);
  createSession(res);
  res.json({ unlocked: true, enabled: true });
}

export function handleSecurityLock(req: Request, res: Response): void {
  clearSession(req, res);
  res.json({ locked: true });
}

export function handleSecurityDisable(req: Request, res: Response): void {
  const record = readRecord();
  const passcode = String((req.body as { passcode?: unknown })?.passcode ?? "");
  if (record.enabled) {
    const allowed =
      isSessionValid(req) || (Boolean(passcode) && verifyPasscodeHash(passcode, record.salt ?? "", record.hash ?? ""));
    if (!allowed) {
      res.status(401).json({ error: "Unlock first or enter the current passcode.", code: "LOCKED" });
      return;
    }
  }
  writeRecord({
    enabled: false,
    rateLimitPerMinute: record.rateLimitPerMinute,
    updatedAt: Date.now(),
  });
  sessions.clear();
  clearSession(req, res);
  res.json({ enabled: false, unlocked: true });
}

export function handleSecurityConfig(req: Request, res: Response): void {
  const record = readRecord();
  if (record.enabled && !isSessionValid(req)) {
    res.status(401).json({ error: "Unlock first to change security settings.", code: "LOCKED" });
    return;
  }
  const raw = (req.body as { rateLimitPerMinute?: unknown })?.rateLimitPerMinute;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    res.status(400).json({ error: "rateLimitPerMinute must be a number (0 disables the limit)." });
    return;
  }
  const rateLimitPerMinute = clampRateLimit(parsed);
  writeRecord({ ...record, rateLimitPerMinute, updatedAt: Date.now() });
  res.json({ enabled: record.enabled, rateLimitPerMinute });
}
