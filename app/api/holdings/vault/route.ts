import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { decryptAccountHoldings, encryptAccountHoldings } from "@/lib/holdingsAccountCrypto";
import { parseHoldingsEnvelope, vaultBodyLimit, type HoldingsEnvelope, type HoldingsVault } from "@/lib/holdingsEnvelope";
import { parsePortfolio, serializePortfolio } from "@/lib/holdingsPortfolio";
import type { HoldingPosition } from "@/components/HoldingsSession";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });

async function vaultRequest(userId: string, write?: { revision: string | null; envelope: HoldingsEnvelope }) {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Holdings storage unavailable");
  const url = new URL("/rest/v1/user_holdings_vaults", base);
  url.searchParams.set("select", "revision,envelope");
  const creating = write?.revision === null;
  if (!creating) url.searchParams.set("user_id", "eq." + userId);
  if (write?.revision) url.searchParams.set("revision", "eq." + write.revision);
  if (creating) url.searchParams.set("on_conflict", "user_id");

  const response = await fetch(url, {
    method: write ? (creating ? "POST" : "PATCH") : "GET",
    headers: {
      apikey: key, Authorization: "Bearer " + key,
      ...(write && { "Content-Type": "application/json",
        Prefer: creating ? "resolution=ignore-duplicates,return=representation" : "return=representation" }),
    },
    body: write ? JSON.stringify({
      ...(creating && { user_id: userId }), revision: crypto.randomUUID(),
      envelope: write.envelope, updated_at: new Date().toISOString(),
    }) : undefined,
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Holdings storage unavailable");
  return (await response.json())[0] ?? null;
}

function openedVault(userId: string, vault: HoldingsVault | null) {
  if (!vault) return { vault: null };
  const envelope = parseHoldingsEnvelope(vault.envelope);
  if (!envelope) throw new Error("Invalid holdings vault");
  if (envelope.version !== 3) return { vault: { revision: vault.revision, envelope } };
  return {
    vault: { revision: vault.revision, envelope },
    positions: parsePortfolio(decryptAccountHoldings(userId, envelope)),
  };
}

function readPositionsBody(value: unknown): HoldingPosition[] | null {
  if (!Array.isArray(value)) return null;
  try {
    return parsePortfolio(JSON.stringify({ portfolioVersion: 2, positions: value }));
  } catch {
    return null;
  }
}

export async function GET() {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  try {
    return json(openedVault(session.sub, await vaultRequest(session.sub)));
  } catch {
    return json({ error: "Holdings are unavailable. Try again shortly." }, 503);
  }
}

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "Invalid request." }, 400);
  }
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({ error: "Missing holdings." }, 400);
    const decoder = new TextDecoder();
    let length = 0;
    let raw = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > vaultBodyLimit) {
        await reader.cancel();
        return json({ error: "The holdings portfolio is too large." }, 413);
      }
      raw += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(raw + decoder.decode());
    const revision = body?.revision;
    const positions = readPositionsBody(body?.positions);
    if (!positions || (revision !== null &&
        (typeof revision !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(revision)))) {
      return json({ error: "Invalid holdings portfolio." }, 400);
    }
    const envelope = encryptAccountHoldings(session.sub, serializePortfolio(positions));
    const vault = await vaultRequest(session.sub, { revision, envelope });
    return vault ? json({ vault, positions }) : json({ error: "Holdings changed on another device. Reload to see the latest version." }, 409);
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Invalid holdings portfolio." }, 400);
    return json({ error: "Holdings are unavailable. Try again shortly." }, 503);
  }
}

export async function DELETE() {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return json({ error: "Holdings are unavailable. Try again shortly." }, 503);
  try {
    const url = new URL("/rest/v1/user_holdings_vaults", base);
    url.searchParams.set("user_id", "eq." + session.sub);
    const response = await fetch(url, {
      method: "DELETE",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        Prefer: "return=minimal",
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return json({ error: "Could not delete the holdings vault." }, 503);
    return json({ ok: true });
  } catch {
    return json({ error: "Could not delete the holdings vault." }, 503);
  }
}
