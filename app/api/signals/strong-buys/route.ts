import { after } from "next/server";
import { getPublishedStrongBuys, loadStrongBuys } from "@/lib/strongBuys";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const headers = { "Content-Type": "application/x-ndjson", "Cache-Control": "private, no-store" };

export async function GET() {
  const published = await getPublishedStrongBuys().catch(() => null);
  if (!published || published.stale) {
    after(async () => {
      try { await loadStrongBuys(); } catch (error) { console.error("Strong Buys refresh failed", error); }
    });
  }
  return new Response(JSON.stringify(published ?? { retry: true }) + "\n", { headers });
}
