import { recordResponse } from "@/lib/workflowUsage";

export function isMissingSessionVersion(body: string) {
  try {
    const { code, message } = JSON.parse(body);
    return code === "42703" && typeof message === "string" && /\bsession_version\b/.test(message);
  } catch {
    return false;
  }
}

export class AdminDataError extends Error {
  constructor(readonly status: number, readonly missingSessionVersion: boolean) {
    super("Server storage request failed (" + status + ")");
  }
}

/** Server-side Supabase calls for account security and workflow state. */
export async function adminData<T>(path: string, options: {
  query?: Record<string, string>; method?: string; body?: object; prefer?: string;
} = {}): Promise<T> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Server storage is not configured");
  const url = new URL("/rest/v1/" + path, base);
  url.search = new URLSearchParams(options.query).toString();
  const response = await fetch(url, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers: {
      apikey: key,
      ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }),
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.prefer ? { Prefer: options.prefer } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    const detail = response.status === 400 ? await response.text().catch(() => "") : "";
    throw new AdminDataError(response.status, isMissingSessionVersion(detail));
  }
  const body = response.status === 204 ? "" : await response.text();
  recordResponse(path, body);
  return body ? JSON.parse(body) as T : undefined as T;
}
