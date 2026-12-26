import { NextResponse } from "next/server";
import { checkRateLimit, clientIp, DIGEST_UNSUBSCRIBE_LIMIT } from "@/lib/authRateLimit";
import { updateUserBillingFields } from "@/lib/billing";
import { appOrigin } from "@/lib/googleOAuth";
import { verifyDigestUnsubscribeToken } from "@/lib/watchlistDigest";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limited = await checkRateLimit(
    `digest-unsub:ip:${clientIp(request)}`,
    DIGEST_UNSUBSCRIBE_LIMIT.limit,
    DIGEST_UNSUBSCRIBE_LIMIT.windowMs,
  );
  const origin = appOrigin() || url.origin;
  if (!limited.ok) return NextResponse.redirect(new URL("/home?digest=error", origin));
  const token = url.searchParams.get("token") ?? "";
  const userId = verifyDigestUnsubscribeToken(token);
  if (!userId) {
    return NextResponse.redirect(new URL("/home?digest=invalid", origin));
  }

  try {
    await updateUserBillingFields(userId, { digest_email_opt_in: false });
  } catch (error) {
    console.error("Digest unsubscribe failed:", error);
    return NextResponse.redirect(new URL("/home?digest=error", origin));
  }

  return NextResponse.redirect(new URL("/home?digest=unsubscribed", origin));
}
