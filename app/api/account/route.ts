import { NextResponse } from "next/server";
import { getSession, hashPassword, normalizeEmail, SESSION_COOKIE, sessionCookieOptions, verifyPassword } from "@/lib/auth";
import { adminData, AdminDataError } from "@/lib/adminData";
import { checkRateLimit } from "@/lib/authRateLimit";
import { verifyAccountCode } from "@/lib/accountCodes";
import { readBoundedJson } from "@/lib/requestGuards";
import { channelsFor, type Channels } from "@/lib/settings";

type Row = {
  name: string; email: string; auth_provider: string; created_at: string;
  avatar_data?: string; email_verification_enabled?: boolean; notification_channels?: Channels;
  digest_email_opt_in: boolean; subscription_status: string | null;
  password_hash?: string;
};
const base = "name,email,auth_provider,created_at,digest_email_opt_in,subscription_status";
function failure(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function GET() {
  const session = await getSession();
  if (!session) return failure("Please sign in again.", 401);
  const id = "eq." + session.sub;
  const query = { user_id: id };
  try {
    const [user] = await adminData<Row[]>("app_users", {
      query: { id, select: base + ",avatar_data,email_verification_enabled,notification_channels" },
    }).catch(error => {
      if (error instanceof AdminDataError && error.status === 400) {
        return adminData<Row[]>("app_users", { query: { id, select: base } });
      }
      throw error;
    });
    const ready = user.email_verification_enabled !== undefined;
    const [sessions, notices] = await Promise.all([
      ready ? adminData<{ device: string; id: string; started_at: string }[]>("account_sessions", {
        query: { ...query, select: "id,device,started_at", expires_at: "gt." + new Date().toISOString(),
          session_version: "eq." + (session.version ?? 0), order: "started_at.desc" },
      }) : [],
      ready ? adminData("account_notices", {
        query: { ...query, select: "message,created_at", order: "created_at.desc", limit: "30" },
      }) : [],
    ]);
    return NextResponse.json({
      ready, provider: user.auth_provider, name: user.name, email: user.email, created: user.created_at,
      avatar: user.avatar_data ?? null, twoFactor: !!user.email_verification_enabled,
      channels: channelsFor(user.notification_channels ?? null, user.digest_email_opt_in !== false),
      sessions: sessions.map(row => ({ device: row.device, current: row.id === session.sid, started: row.started_at })),
      notices,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return failure("Could not load account settings.", 503);
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return failure("Please sign in again.", 401);
  const version = session.version ?? 0;
  const query = { id: "eq." + session.sub, session_version: "eq." + version, select: "id" };
  const data = await readBoundedJson(request, 140000).catch(() => null) as Record<string, unknown> | null;
  if (!data || typeof data.action !== "string") return failure("Invalid settings.");
  const { action } = data;
  const changes: Record<string, unknown> = {};
  const sensitive = ["email", "password", "delete", "twoFactor", "logout"].includes(action);
  try {
    if (action === "profile") {
      if (typeof data.name !== "string" || !data.name.trim() || data.name.length > 70) return failure("Enter a display name.");
      changes.name = data.name.trim();
      if (data.avatar !== undefined) {
        if (data.avatar !== null && (typeof data.avatar !== "string" || !/^data:image\/jpeg;base64,[a-z0-9+/]+=*$/i.test(data.avatar))) return failure("Invalid profile image.");
        changes.avatar_data = data.avatar;
      }
    } else if (action === "channels") {
      if (!data.channels || typeof data.channels !== "object") return failure("Invalid preferences.");
      const channels = data.channels as Channels;
      const clean = channelsFor(channels, channels.signals?.email === true);
      if (Object.values(clean).some(value => typeof value.app !== "boolean")) return failure("Invalid preferences.");
      changes.notification_channels = clean;
      changes.digest_email_opt_in = clean.signals.email;
    } else if (sensitive) {
      const limit = await checkRateLimit("account:" + session.sub, 12, 900000);
      if (!limit.ok) return failure("Try again in 15 minutes.", 429);
      const [user] = await adminData<Row[]>("app_users", { query: { ...query, select: base + ",password_hash" } });
      if (!user) return failure("Please sign in again.", 401);
      const google = user.auth_provider === "google";
      if (google && !["delete", "logout"].includes(action)) return failure("Manage sign-in through Google.");
      if (action !== "logout" && !google && (typeof data.password !== "string" ||
          data.password.length > 1024 || !await verifyPassword(data.password, user.password_hash))) {
        return failure("Check your current password.");
      }
      changes.session_version = version + 1;
      if (action === "delete" && user.subscription_status && !["canceled", "incomplete_expired"].includes(user.subscription_status)) {
        return failure("Cancel your subscription and wait until it ends before deleting this account.");
      }
      if (action === "password") {
        if (typeof data.next !== "string" || data.next.length < 8 || data.next.length > 1024) return failure("Use at least 8 characters.");
        changes.password_hash = await hashPassword(data.next);
      }
      if (action === "email") {
        const email = normalizeEmail(String(data.next ?? ""));
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || email === user.email) return failure("Enter a new email address.");
        changes.email = email;
      }
      if (action === "twoFactor") changes.email_verification_enabled = data.enabled === true;
      if (action !== "logout") {
        const purpose = action === "delete" ? "account deletion" : action === "twoFactor"
          ? (data.enabled ? "enabling sign-in codes" : "disabling sign-in codes") : action + " change";
        const verified = await verifyAccountCode(session.sub, version, user.email, purpose, data.code);
        if (verified === "sent") return NextResponse.json({ challenge: "current" });
        if (verified !== "verified") return failure("Invalid or expired code. Check your email or try again later.");
        if (action === "email") {
          const target = await verifyAccountCode(session.sub, version, String(changes.email), "new email", data.newCode);
          if (target === "sent") return NextResponse.json({ challenge: "new" });
          if (target !== "verified") return failure("Invalid new email code.");
        }
      }
    } else return failure("Unknown setting.");

    const deleting = action === "delete";
    const updated = await adminData<unknown[]>("app_users", {
      method: deleting ? "DELETE" : "PATCH", prefer: "return=representation",
      query: deleting ? { ...query, or: "(subscription_status.is.null,subscription_status.in.(canceled,incomplete_expired))" } : query,
      body: deleting ? undefined : changes,
    });
    if (!updated.length) return failure("Your account changed. Please sign in again.", 409);
    const response = NextResponse.json({ ok: true, signOut: sensitive });
    if (sensitive) response.cookies.set(SESSION_COOKIE, "", sessionCookieOptions(0));
    return response;
  } catch (error) {
    if (error instanceof AdminDataError && error.status === 409) return failure("That change conflicts with an existing account.");
    return failure("Could not save this setting. Try again later.", 503);
  }
}
