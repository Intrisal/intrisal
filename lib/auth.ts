/**
 * Intrisal account auth — scrypt password hashes + Google OAuth + signed session cookie.
 * Uses the existing Supabase service role; does not touch platform UI files.
 */

import { recordResponse } from "@/lib/workflowUsage";
import { randomBytes, scrypt, timingSafeEqual } from "crypto";
import { promisify } from "node:util";
import { cookies, headers } from "next/headers";
import { formatSignupErrors, validateSignupFields, type HearAbout } from "@/lib/authOptions";
import {
  createSessionToken,
  SESSION_COOKIE,
  sessionCookieOptions,
  verifySessionToken,
  type SessionPayload,
} from "@/lib/authSession";
import { readSessionAccount } from "@/lib/sessionAccount";
import { adminData, isMissingSessionVersion } from "@/lib/adminData";
import type { GoogleProfile } from "@/lib/googleOAuth";
import { TERMS_VERSION } from "@/lib/legal";
import { authSecretOrEmpty } from "@/lib/authSecret";
import {
  isMissingOnboardingProgress,
  isOnboardingProgress,
  type OnboardingProgress,
} from "@/lib/onboardingProgress";

export { HEAR_ABOUT_OPTIONS, type HearAbout } from "@/lib/authOptions";

export type AuthProvider = "password" | "google";

export type AppUser = {
  id: string;
  name: string;
  email: string;
  auth_provider: AuthProvider;
  hear_about: HearAbout | null;
  hear_about_other: string | null;
  created_at: string;
  sessionVersion: number;
};

type StoredUser = Omit<AppUser, "sessionVersion"> & {
  session_version?: number;
  password_hash: string | null;
  google_sub: string | null;
};

const SCRYPT_KEYLEN = 64;
const LEGACY_USER_SELECT =
  "id,name,email,auth_provider,password_hash,google_sub,hear_about,hear_about_other,created_at";
const USER_SELECT = LEGACY_USER_SELECT + ",session_version";

function authSecret() {
  return authSecretOrEmpty();
}

function hasAuthStore() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY && authSecret());
}

async function rest<T>(
  table: string,
  query: Record<string, string>,
  rows?: object | object[],
  method = rows ? "POST" : "GET",
  prefer = "return=representation",
): Promise<T> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Supabase credentials are missing");
  const url = new URL("/rest/v1/" + table, base);
  url.search = new URLSearchParams(query).toString();
  const response = await fetch(url, {
    method,
    headers: {
      apikey: key,
      ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }),
      "User-Agent": "Intrisal-server/1.0",
      ...(rows ? { "Content-Type": "application/json", Prefer: prefer } : {}),
    },
    body: rows ? JSON.stringify(rows) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (table === "app_users" && query.select === USER_SELECT && isMissingSessionVersion(detail)) {
      return rest<T>(table, { ...query, select: LEGACY_USER_SELECT }, rows, method, prefer);
    }
    if (response.status === 404 || detail.includes("PGRST205")) {
      throw new Error("Auth table is missing. Run supabase/auth-schema.sql in the Supabase SQL editor.");
    }
    if (
      response.status === 409 ||
      detail.includes("23505") ||
      /duplicate key|unique constraint/i.test(detail)
    ) {
      throw new Error("An account with that email already exists");
    }
    throw new Error(`Supabase ${table} HTTP ${response.status}${detail ? ": " + detail.slice(0, 200) : ""}`);
  }
  if (response.status === 204) return undefined as T;
  const body = await response.text();
  recordResponse(table, body);
  return JSON.parse(body);
}

function toAppUser(user: StoredUser): AppUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    auth_provider: user.auth_provider,
    hear_about: user.hear_about,
    hear_about_other: user.hear_about_other,
    created_at: user.created_at,
    sessionVersion: user.session_version ?? 0,
  };
}

export function consumeAuthRateBucket(bucketKey: string, limit: number, windowSeconds: number) {
  return rest<number>("rpc/consume_auth_rate_bucket", {}, {
    p_key: bucketKey, p_limit: limit, p_window_seconds: windowSeconds,
  });
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

const derivePasswordKey = promisify(scrypt);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = (await derivePasswordKey(password, salt, SCRYPT_KEYLEN) as Buffer).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [algo, salt, hash] = stored.split("$");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const prev = Buffer.from(hash, "hex");
  if (prev.length !== SCRYPT_KEYLEN) return false;
  const next = await derivePasswordKey(password, salt, SCRYPT_KEYLEN) as Buffer;
  return timingSafeEqual(prev, next);
}

export async function createSessionValue(user: Pick<AppUser, "id" | "email" | "name" | "sessionVersion">, onboardingPending = false) {
  const token = await createSessionToken(user, onboardingPending);
  try {
    const session = await verifySessionToken(token);
    const agent = (await headers()).get("user-agent") ?? "";
    const device = agent.match(/Edg|Firefox|Chrome|Safari/)?.[0] ?? "Browser";
    const platform = agent.match(/Windows|Android|iPhone|iPad|Mac OS|Linux/)?.[0] ?? "device";
    if (session?.sid) await adminData("account_sessions", { body: {
      id: session.sid, user_id: user.id, session_version: user.sessionVersion,
      device: device + " on " + platform, expires_at: new Date(session.exp * 1000).toISOString(),
    } });
  } catch {
    console.warn("Session history unavailable");
  }
  return token;
}

export async function readOnboardingProgress(userId: string): Promise<{ available: boolean; progress: OnboardingProgress | null }> {
  try {
    const rows = await rest<{ onboarding_progress: string | null }[]>("app_users", {
      id: "eq." + userId,
      select: "onboarding_progress",
      limit: "1",
    });
    if (!rows.length) throw new Error("Account unavailable");
    const progress = rows[0]!.onboarding_progress;
    return { available: true, progress: isOnboardingProgress(progress) ? progress : null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (isMissingOnboardingProgress(message)) return { available: false, progress: null };
    throw error;
  }
}

export async function writeOnboardingProgress(userId: string, progress: OnboardingProgress | null) {
  try {
    await rest("app_users", { id: "eq." + userId }, { onboarding_progress: progress }, "PATCH");
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (isMissingOnboardingProgress(message)) return false;
    throw error;
  }
}

export async function onboardingPendingForUser(userId: string, fallback = false) {
  const stored = await readOnboardingProgress(userId).catch(() => ({ available: false, progress: null }));
  if (!stored.available) return fallback;
  return stored.progress !== null;
}

async function insertAppUser(row: Record<string, unknown>) {
  try {
    return await rest<StoredUser[]>("app_users", { select: USER_SELECT }, { ...row, onboarding_progress: "appearance" }, "POST", "return=representation");
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!isMissingOnboardingProgress(message)) throw error;
    return rest<StoredUser[]>("app_users", { select: USER_SELECT }, row, "POST", "return=representation");
  }
}

export { SESSION_COOKIE, sessionCookieOptions };
export type { SessionPayload };

export async function findUserByEmail(email: string) {
  const rows = await rest<StoredUser[]>("app_users", {
    email: "eq." + normalizeEmail(email),
    select: USER_SELECT,
    limit: "1",
  });
  return rows[0] ?? null;
}

export type HoldingsDisplayCurrency = "USD" | "CAD";

export async function readHoldingsDisplayCurrency(userId: string) {
  const rows = await rest<{ holdings_display_currency: HoldingsDisplayCurrency | null }[]>("app_users", {
    id: "eq." + userId,
    select: "holdings_display_currency",
  });
  if (!rows.length) throw new Error("Account unavailable");
  return rows[0]!.holdings_display_currency;
}

export async function readWatchlistSort(userId: string): Promise<unknown> {
  const rows = await rest<{ watchlist_sort: unknown }[]>("app_users", {
    id: "eq." + userId,
    select: "watchlist_sort",
  });
  if (!rows.length) throw new Error("Account unavailable");
  return rows[0]!.watchlist_sort ?? null;
}

export async function writeWatchlistSort(userId: string, sort: object) {
  await rest("app_users", { id: "eq." + userId, select: "watchlist_sort" }, { watchlist_sort: sort }, "PATCH");
}

export async function readSignalAlerts(userId: string): Promise<unknown> {
  const rows = await rest<{ signal_alerts: unknown }[]>("app_users", {
    id: "eq." + userId,
    select: "signal_alerts",
  });
  if (!rows.length) throw new Error("Account unavailable");
  return rows[0]!.signal_alerts ?? null;
}

export async function writeSignalAlerts(userId: string, alerts: object, previous: unknown) {
  const rows = await rest<{ signal_alerts: object }[]>("app_users", {
    id: "eq." + userId, select: "signal_alerts",
    signal_alerts: previous === null ? "is.null" : "eq." + JSON.stringify(previous),
  }, { signal_alerts: alerts }, "PATCH");
  return rows[0]?.signal_alerts ?? null;
}

export async function writeHoldingsDisplayCurrency(userId: string, currency: HoldingsDisplayCurrency, initialize: boolean) {
  const rows = await rest<{ holdings_display_currency: HoldingsDisplayCurrency }[]>("app_users", {
    id: "eq." + userId,
    select: "holdings_display_currency",
    ...(initialize && { holdings_display_currency: "is.null" }),
  }, { holdings_display_currency: currency }, "PATCH");
  return rows[0]?.holdings_display_currency ?? await readHoldingsDisplayCurrency(userId);
}

export async function findUserByGoogleSub(sub: string) {
  const rows = await rest<StoredUser[]>("app_users", {
    google_sub: "eq." + sub,
    select: USER_SELECT,
    limit: "1",
  });
  return rows[0] ?? null;
}

export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  hearAbout: HearAbout;
  hearAboutOther: string | null;
}) {
  if (!hasAuthStore()) throw new Error("Auth storage is not configured");
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  const errors = Object.values(validateSignupFields(input));
  if (errors.length) throw new Error(formatSignupErrors(errors));
  const other = input.hearAbout === "other" ? (input.hearAboutOther ?? "").trim() : null;

  const existing = await findUserByEmail(email);
  if (existing) {
    if (existing.auth_provider === "google") {
      throw new Error("This email is already registered with Google. Sign in with Google instead.");
    }
    throw new Error("An account with that email already exists");
  }

  const rows = await insertAppUser({
    name,
    email,
    auth_provider: "password",
    password_hash: await hashPassword(input.password),
    google_sub: null,
    hear_about: input.hearAbout,
    hear_about_other: other,
    trial_used: false,
    trial_ends_at: null,
    terms_accepted_at: new Date().toISOString(),
    terms_version: TERMS_VERSION,
  });
  const user = Array.isArray(rows) ? rows[0] : rows;
  if (!user?.id) throw new Error("Could not create account");
  return toAppUser(user);
}

/**
 * Create or reuse a Google account. Same email cannot also hold a password account.
 */
export class GoogleSignupConsentRequired extends Error {
  constructor() { super("Please agree to the Terms of Service and Privacy Policy before creating an account with Google."); }
}

export async function upsertGoogleUser(profile: GoogleProfile, acceptedTermsVersion?: string) {
  if (!hasAuthStore()) throw new Error("Auth storage is not configured");
  if (!profile.email_verified) {
    throw new Error("Your Google email must be verified to continue.");
  }

  const email = normalizeEmail(profile.email);
  const name = profile.name.trim() || email.split("@")[0] || "Intrisal user";
  if (!email) throw new Error("Google did not return an email.");

  const bySub = await findUserByGoogleSub(profile.sub);
  if (bySub) return { user: toAppUser(bySub), created: false };

  const existing = await findUserByEmail(email);
  if (existing) {
    if (existing.auth_provider === "password") {
      throw new Error("An account with that email already exists. Sign in with your password.");
    }
    // Never attach a second Google identity to an existing Google row.
    if (existing.google_sub && existing.google_sub !== profile.sub) {
      throw new Error("This email is already linked to a different Google account. Sign in with that account, or use another email.");
    }
    if (existing.google_sub === profile.sub) {
      return { user: toAppUser(existing), created: false };
    }
    // First-time Google link on a google-provider row that somehow lacks a sub.
    const linked = await rest<StoredUser[]>(
      "app_users",
      { id: "eq." + existing.id, select: USER_SELECT },
      { google_sub: profile.sub },
      "PATCH",
    );
    return { user: toAppUser(linked[0] ?? { ...existing, google_sub: profile.sub }), created: false };
  }

  if (acceptedTermsVersion !== TERMS_VERSION) throw new GoogleSignupConsentRequired();

  const rows = await insertAppUser({
    name,
    email,
    auth_provider: "google",
    password_hash: null,
    google_sub: profile.sub,
    hear_about: null,
    hear_about_other: null,
    trial_used: false,
    trial_ends_at: null,
    terms_accepted_at: new Date().toISOString(),
    terms_version: acceptedTermsVersion,
  });
  const user = Array.isArray(rows) ? rows[0] : rows;
  if (!user?.id) throw new Error("Could not create Google account");
  return { user: toAppUser(user), created: true };
}

export async function authenticateUser(email: string, password: string) {
  if (!hasAuthStore()) throw new Error("Auth storage is not configured");
  if (!email.trim() || !password) throw new Error("Email and password are required");
  const user = await findUserByEmail(email);
  if (!user) throw new Error("Invalid email or password");
  if (user.auth_provider === "google") {
    throw new Error("This email uses Google sign-in. Continue with Google instead.");
  }
  if (!await verifyPassword(password, user.password_hash)) {
    throw new Error("Invalid email or password");
  }
  return toAppUser(user);
}

export async function getSession(): Promise<SessionPayload | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await verifySessionToken(token);
  if (!session) return null;
  return await readSessionAccount(session).catch(() => null) ? session : null;
}

export function publicUser(user: AppUser) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    provider: user.auth_provider,
    hearAbout: user.hear_about,
    hearAboutOther: user.hear_about_other,
  };
}

/** Invalidate all existing session cookies for this account. */
export async function bumpSessionVersion(userId: string) {
  if (!hasAuthStore() || !userId) return;
  const rows = await rest<{ session_version?: number }[]>("app_users", {
    id: "eq." + userId,
    select: "session_version",
    limit: "1",
  });
  const current = rows[0]?.session_version ?? 0;
  await rest(
    "app_users",
    { id: "eq." + userId },
    { session_version: current + 1 },
    "PATCH",
    "return=minimal",
  );
}
