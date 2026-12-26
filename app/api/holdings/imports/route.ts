import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { readBoundedJson } from "@/lib/requestGuards";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });

const BROKERS = new Set(["wealthsimple", "questrade", "generic", "custom"]);
const MODES = new Set(["merge", "replace"]);

type ImportBody = {
  source?: string;
  broker?: string | null;
  rowCount?: number;
  importedCount?: number;
  skippedCount?: number;
  warnedCount?: number;
  mode?: string;
};

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "Invalid request." }, 400);
  }

  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return json({ error: "Import history is unavailable. Try again shortly." }, 503);

  let body: ImportBody;
  try {
    body = await readBoundedJson(request, 4096) as ImportBody;
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const source = body.source;
  const broker = body.broker ?? null;
  const mode = body.mode;
  const rowCount = body.rowCount;
  const importedCount = body.importedCount;
  const skippedCount = body.skippedCount;
  const warnedCount = body.warnedCount;

  if ((source !== "csv" && source !== "paste" && source !== "screenshot")
      || (broker !== null && !BROKERS.has(broker))
      || !mode || !MODES.has(mode)
      || ![rowCount, importedCount, skippedCount, warnedCount].every(
        value => Number.isInteger(value) && (value as number) >= 0,
      )) {
    return json({ error: "Invalid import metadata." }, 400);
  }

  try {
    const response = await fetch(new URL("/rest/v1/user_holdings_import_runs", base), {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        user_id: session.sub,
        source,
        broker,
        row_count: rowCount,
        imported_count: importedCount,
        skipped_count: skippedCount,
        warned_count: warnedCount,
        mode,
      }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return json({ error: "Could not record import metadata." }, 503);
    const [row] = await response.json();
    return json({
      run: {
        id: row.id,
        importedAt: row.imported_at,
        source: row.source,
        broker: row.broker,
        rowCount: row.row_count,
        importedCount: row.imported_count,
        skippedCount: row.skipped_count,
        warnedCount: row.warned_count,
        mode: row.mode,
      },
    });
  } catch {
    return json({ error: "Could not record import metadata." }, 503);
  }
}
