import { getPublishedStrongBuys } from "@/lib/strongBuys";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const headers = { "Content-Type": "application/x-ndjson", "Cache-Control": "private, no-store" };

export async function GET() {
  const published = await getPublishedStrongBuys().catch(error => {
    console.error("Screener snapshot unavailable", error);
    return null;
  });
  return new Response(JSON.stringify(published ?? { retry: true }) + "\n", {
    headers,
    status: published ? 200 : 503,
  });
}
