/**
 * Session / HMAC signing secret. Production requires AUTH_SECRET so a leaked
 * CRON_SECRET cannot forge cookies, OAuth state, or rate-limit keys.
 */

export function resolveAuthSecret() {
  const auth = process.env.AUTH_SECRET?.trim() || "";
  if (auth) return auth;

  const production =
    process.env.VERCEL_ENV === "production" ||
    process.env.NODE_ENV === "production";
  if (production) {
    throw new Error("AUTH_SECRET is required in production");
  }

  return process.env.CRON_SECRET?.trim() || "";
}

export function authSecretOrEmpty() {
  try {
    return resolveAuthSecret();
  } catch {
    return "";
  }
}
