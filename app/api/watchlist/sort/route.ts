import { NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/requestGuards";
import { getSession, readWatchlistSort, writeWatchlistSort } from "@/lib/auth";
import { normalizeWatchSort } from "@/lib/watchlistSort";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => NextResponse.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});

export async function GET() {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  try {
    return json({ sort: normalizeWatchSort(await readWatchlistSort(session.sub)) });
  } catch {
    return json({ error: "Could not load the watchlist sort." }, 503);
  }
}

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "Invalid request." }, 400);
  }
  const sort = normalizeWatchSort(await readBoundedJson(request, 1024).catch(() => null));
  if (!sort) return json({ error: "Invalid sort." }, 400);
  try {
    await writeWatchlistSort(session.sub, sort);
    return json({ sort });
  } catch {
    return json({ error: "Could not save the watchlist sort." }, 503);
  }
}
