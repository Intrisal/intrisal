import { NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/requestGuards";
import { getSession, readHoldingsDisplayCurrency, writeHoldingsDisplayCurrency } from "@/lib/auth";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => NextResponse.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});

export async function GET() {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  try {
    return json({ currency: await readHoldingsDisplayCurrency(session.sub) });
  } catch {
    return json({ error: "Could not load the account display currency." }, 503);
  }
}

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "Invalid request." }, 400);
  }
  const body = await readBoundedJson(request, 1024).catch(() => null) as { currency?: unknown; initialize?: unknown } | null;
  const currency = body?.currency;
  if (currency !== "USD" && currency !== "CAD") return json({ error: "Choose USD or CAD." }, 400);
  try {
    return json({ currency: await writeHoldingsDisplayCurrency(session.sub, currency, body?.initialize === true) });
  } catch {
    return json({ error: "Could not save the account display currency." }, 503);
  }
}
