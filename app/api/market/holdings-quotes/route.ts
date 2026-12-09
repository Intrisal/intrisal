import { NextResponse } from "next/server";
import { readQuoteCatalog } from "@/lib/quoteCatalog";

export async function GET(request: Request) {
  try {
    const { quotes, names, etag } = await readQuoteCatalog();
    const headers = { "Cache-Control": "private, no-cache", ETag: etag };
    if (request.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers });
    }
    return NextResponse.json({ quotes, names }, { headers });
  } catch {
    return NextResponse.json({ error: "Closing prices are unavailable." }, { status: 502 });
  }
}
