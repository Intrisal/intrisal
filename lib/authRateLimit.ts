import { createHmac } from "node:crypto";
import { consumeAuthRateBucket } from "@/lib/auth";

type RateLimit = { ok: true } | { ok: false; retryAfterSec: number; status: 429 | 503 };

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

const MAX_KEYS = 5_000;

function prune(now: number) {
  if (buckets.size < MAX_KEYS) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  if (buckets.size < MAX_KEYS) return;
  // Drop oldest half if still oversized (cold start / flood).
  let i = 0;
  for (const key of buckets.keys()) {
    if (i++ % 2 === 0) buckets.delete(key);
  }
}

function checkLocalRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimit {
  const now = Date.now();
  prune(now);
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  if (bucket.count >= limit) {
    return { ok: false, status: 429, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { ok: true };
}

export async function checkRateLimit(key: string, limit: number, windowMs: number): Promise<RateLimit> {
  if (!process.env.VERCEL && process.env.AUTH_SHARED_RATE_LIMIT !== "1") {
    return checkLocalRateLimit(key, limit, windowMs);
  }
  try {
    const { resolveAuthSecret } = await import("@/lib/authSecret");
    const secret = resolveAuthSecret();
    if (!secret) throw new Error("Rate limiter requires AUTH_SECRET");
    const hash = createHmac("sha256", secret).update("auth-rate-limit:").update(key).digest("hex");
    const retryAfterSec = await consumeAuthRateBucket(hash, limit, Math.ceil(windowMs / 1000));
    if (!Number.isInteger(retryAfterSec) || retryAfterSec < 0) throw new Error("Invalid rate limit response");
    return retryAfterSec === 0 ? { ok: true } : { ok: false, status: 429, retryAfterSec };
  } catch (error) {
    console.error("Shared auth rate limiter unavailable", error);
    return { ok: false, status: 503, retryAfterSec: 30 };
  }
}

export function clientIp(request: Request) {
  const forwarded = request.headers.get(process.env.VERCEL ? "x-vercel-forwarded-for" : "x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const real = process.env.VERCEL ? null : request.headers.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  return "unknown";
}

/** Signup: 5 attempts / hour / IP */
export const SIGNUP_LIMIT = { limit: 5, windowMs: 60 * 60 * 1000 } as const;

/** Login: 20 attempts / 15 min / IP */
export const LOGIN_IP_LIMIT = { limit: 20, windowMs: 15 * 60 * 1000 } as const;

/** Login: 8 attempts / 15 min / email */
export const LOGIN_EMAIL_LIMIT = { limit: 8, windowMs: 15 * 60 * 1000 } as const;

/** Any API call: 360 requests / minute / IP */
export const API_IP_LIMIT = { limit: 360, windowMs: 60 * 1000 } as const;

/** Scheduled jobs: 30 requests / minute / IP */
export const CRON_IP_LIMIT = { limit: 30, windowMs: 60 * 1000 } as const;

/** Digest unsubscribe links: 20 attempts / hour / IP */
export const DIGEST_UNSUBSCRIBE_LIMIT = { limit: 20, windowMs: 60 * 60 * 1000 } as const;
