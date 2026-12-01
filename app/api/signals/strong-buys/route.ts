import { after } from "next/server";
import { getPublishedStrongBuys, loadStrongBuys, subscribeStrongBuys } from "@/lib/strongBuys";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const headers = { "Content-Type": "application/x-ndjson", "Cache-Control": "private, no-store" };

export async function GET() {
  const published = await getPublishedStrongBuys().catch(() => null);
  if (published) {
    if (published.stale) after(async () => {
      try { await loadStrongBuys(); } catch (error) { console.error("Strong Buys refresh failed", error); }
    });
    return new Response(JSON.stringify(published) + "\n", { headers });
  }

  const encoder = new TextEncoder();
  let close = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let cancelled = false;
      function send(payload: object) {
        if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(payload) + "\n"));
      }
      const unsubscribe = subscribeStrongBuys(send);
      close = () => { cancelled = true; unsubscribe(); };
      void loadStrongBuys().then(
        (snapshot) => send(snapshot ?? { retry: true }),
        (error) => {
          console.error("Strong Buys refresh failed", error);
          send({ error: "Could not refresh Strong Buys" });
        },
      ).finally(() => {
        if (!cancelled) controller.close();
        close();
      });
    },
    cancel() { close(); },
  });
  return new Response(stream, { headers });
}
