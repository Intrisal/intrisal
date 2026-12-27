import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isCrossOriginMutation, readBoundedJson } from "@/lib/requestGuards";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });
const publicKeyPattern = /^[A-Za-z0-9_-]{80,200}$/;
const sealedPattern = /^[A-Za-z0-9_-]+$/;
const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type DeviceRow = {
  id: string;
  public_key: string;
  confirm_code: string;
  desktop_public_key: string | null;
  wrapped_iv: string | null;
  wrapped_ciphertext: string | null;
  status: string;
  expires_at: string;
};

function store() {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  return { base, key };
}

async function deviceRequest(path: string, init: RequestInit) {
  const config = store();
  if (!config) throw new Error("Holdings storage unavailable");
  const response = await fetch(new URL(path, config.base), {
    ...init,
    headers: {
      apikey: config.key,
      Authorization: "Bearer " + config.key,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Holdings storage unavailable");
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

function live(row: DeviceRow | null) {
  return !!row && Date.parse(row.expires_at) > Date.now();
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  const id = new URL(request.url).searchParams.get("id");
  try {
    if (id) {
      if (!idPattern.test(id)) return json({ error: "Invalid request." }, 400);
      const rows = await deviceRequest(
        "/rest/v1/user_holdings_device_requests?id=eq." + id + "&user_id=eq." + session.sub
          + "&select=id,public_key,confirm_code,desktop_public_key,wrapped_iv,wrapped_ciphertext,status,expires_at",
        { method: "GET" },
      ) as DeviceRow[];
      const row = rows[0] ?? null;
      if (!live(row)) return json({ error: "That holdings request expired." }, 404);
      if (row!.status === "approved" && row!.desktop_public_key && row!.wrapped_iv && row!.wrapped_ciphertext) {
        return json({
          status: "approved",
          code: row!.confirm_code,
          desktopPublicKey: row!.desktop_public_key,
          wrappedKey: { iv: row!.wrapped_iv, ciphertext: row!.wrapped_ciphertext },
        });
      }
      return json({ status: row!.status, code: row!.confirm_code });
    }
    const rows = await deviceRequest(
      "/rest/v1/user_holdings_device_requests?user_id=eq." + session.sub
        + "&status=eq.pending&expires_at=gt." + encodeURIComponent(new Date().toISOString())
        + "&select=id,public_key,confirm_code,expires_at&order=created_at.desc&limit=3",
      { method: "GET" },
    ) as DeviceRow[];
    return json({
      requests: rows.map(row => ({ id: row.id, code: row.confirm_code, publicKey: row.public_key })),
    });
  } catch {
    return json({ error: "Holdings are unavailable. Try again shortly." }, 503);
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  if (isCrossOriginMutation(request) || !request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "Invalid request." }, 400);
  }
  try {
    const body = await readBoundedJson(request, 1024) as { publicKey?: unknown };
    if (typeof body.publicKey !== "string" || !publicKeyPattern.test(body.publicKey)) {
      return json({ error: "Invalid request." }, 400);
    }
    const now = new Date();
    await deviceRequest(
      "/rest/v1/user_holdings_device_requests?user_id=eq." + session.sub
        + "&status=eq.pending&expires_at=lt." + encodeURIComponent(now.toISOString()),
      { method: "DELETE", headers: { Prefer: "return=minimal" } },
    );
    const pending = await deviceRequest(
      "/rest/v1/user_holdings_device_requests?user_id=eq." + session.sub
        + "&status=eq.pending&expires_at=gt." + encodeURIComponent(now.toISOString())
        + "&select=id",
      { method: "GET" },
    ) as { id: string }[];
    if (pending.length >= 3) return json({ error: "Too many browsers are waiting to open holdings." }, 429);
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1000000).padStart(6, "0");
    const expires = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
    const created = await deviceRequest("/rest/v1/user_holdings_device_requests", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        user_id: session.sub,
        public_key: body.publicKey,
        confirm_code: code,
        expires_at: expires,
      }),
    }) as DeviceRow[];
    const row = created[0];
    if (!row) throw new Error("missing");
    return json({ id: row.id, code: row.confirm_code, expiresAt: expires });
  } catch {
    return json({ error: "Holdings are unavailable. Try again shortly." }, 503);
  }
}

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  if (isCrossOriginMutation(request) || !request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "Invalid request." }, 400);
  }
  try {
    const body = await readBoundedJson(request, 2048) as {
      id?: unknown; desktopPublicKey?: unknown; wrappedKey?: { iv?: unknown; ciphertext?: unknown };
    };
    const iv = body.wrappedKey?.iv;
    const ciphertext = body.wrappedKey?.ciphertext;
    if (typeof body.id !== "string" || !idPattern.test(body.id)
      || typeof body.desktopPublicKey !== "string" || !publicKeyPattern.test(body.desktopPublicKey)
      || typeof iv !== "string" || typeof ciphertext !== "string"
      || !sealedPattern.test(iv) || !sealedPattern.test(ciphertext)
      || iv.length < 16 || iv.length > 24 || ciphertext.length < 40 || ciphertext.length > 120) {
      return json({ error: "Invalid request." }, 400);
    }
    const updated = await deviceRequest(
      "/rest/v1/user_holdings_device_requests?id=eq." + body.id + "&user_id=eq." + session.sub
        + "&status=eq.pending&expires_at=gt." + encodeURIComponent(new Date().toISOString()),
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          status: "approved",
          desktop_public_key: body.desktopPublicKey,
          wrapped_iv: iv,
          wrapped_ciphertext: ciphertext,
        }),
      },
    ) as DeviceRow[];
    if (!updated[0]) return json({ error: "That holdings request is no longer waiting." }, 409);
    return json({ ok: true });
  } catch {
    return json({ error: "Holdings are unavailable. Try again shortly." }, 503);
  }
}

export async function DELETE(request: Request) {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  if (isCrossOriginMutation(request) || !request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "Invalid request." }, 400);
  }
  try {
    const body = await readBoundedJson(request, 512) as { id?: unknown };
    if (typeof body.id !== "string" || !idPattern.test(body.id)) return json({ error: "Invalid request." }, 400);
    await deviceRequest(
      "/rest/v1/user_holdings_device_requests?id=eq." + body.id + "&user_id=eq." + session.sub + "&status=eq.pending",
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "denied" }),
      },
    );
    return json({ ok: true });
  } catch {
    return json({ error: "Holdings are unavailable. Try again shortly." }, 503);
  }
}
