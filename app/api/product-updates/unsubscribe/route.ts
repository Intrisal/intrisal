import { NextResponse } from "next/server";
import { checkRateLimit, clientIp, DIGEST_UNSUBSCRIBE_LIMIT } from "@/lib/authRateLimit";
import { optOutOfProductEmails, verifyProductUnsubscribeToken } from "@/lib/productUpdates";

export const dynamic = "force-dynamic";

function page(message: string, status = 200) {
  return new NextResponse(
    `<!DOCTYPE html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Intrisal</title>` +
    `<body style="font-family:Outfit,system-ui,sans-serif;max-width:440px;margin:80px auto;padding:0 24px;line-height:1.6"><h1>Intrisal</h1><p>${message}</p></body>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

export async function GET(request: Request) {
  const limited = await checkRateLimit(
    `product-unsub:ip:${clientIp(request)}`,
    DIGEST_UNSUBSCRIBE_LIMIT.limit,
    DIGEST_UNSUBSCRIBE_LIMIT.windowMs,
  );
  if (!limited.ok) return page("Too many requests. Please try again later.", 429);
  const userId = verifyProductUnsubscribeToken(new URL(request.url).searchParams.get("token") ?? "");
  if (!userId) return page("This unsubscribe link is not valid.", 400);
  try {
    await optOutOfProductEmails(userId);
  } catch {
    console.error("Product email unsubscribe failed");
    return page("We could not unsubscribe you. Please try again.", 500);
  }
  return page("You are unsubscribed from product update emails.");
}
