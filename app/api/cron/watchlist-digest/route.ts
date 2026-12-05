import { NextResponse } from "next/server";
import {
  evaluateAccess,
  getBillingUser,
  updateUserBillingFields,
} from "@/lib/billing";
import { authorizedCron } from "@/lib/cronAuth";
import { appOrigin } from "@/lib/googleOAuth";
import { mailConfigured, sendEmail, watchlistDigestEmail } from "@/lib/mail";
import {
  buildWatchlistDigest,
  createDigestUnsubscribeToken,
  DIGEST_SEND_COOLDOWN_DAYS,
} from "@/lib/watchlistDigest";
import { listNonEmptyWatchlists } from "@/lib/watchlistStore";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SEND_GAP_MS = 120;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function GET(request: Request) {
  if (!authorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!mailConfigured()) {
    return NextResponse.json({
      considered: 0,
      sent: 0,
      skipped: 0,
      failed: 0,
      error: "Email is not configured",
    });
  }

  const origin = appOrigin() || "https://www.intrisal.com";
  const cooldownMs = DIGEST_SEND_COOLDOWN_DAYS * 86_400_000;
  const now = Date.now();

  let considered = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  try {
    const watchlists = await listNonEmptyWatchlists();
    for (const row of watchlists) {
      considered += 1;
      try {
        const user = await getBillingUser(row.userId);
        if (!user?.email) {
          skipped += 1;
          continue;
        }
        if (user.digest_email_opt_in === false) {
          skipped += 1;
          continue;
        }
        const access = evaluateAccess(user);
        if (!access.hasAccess) {
          skipped += 1;
          continue;
        }
        const lastSent = user.digest_email_last_sent_at
          ? Date.parse(user.digest_email_last_sent_at)
          : NaN;
        if (Number.isFinite(lastSent) && now - lastSent < cooldownMs) {
          skipped += 1;
          continue;
        }

        const digest = await buildWatchlistDigest(row.tickers);
        const unsubToken = createDigestUnsubscribeToken(user.id);
        const content = watchlistDigestEmail({
          name: user.name || "there",
          homeUrl: `${origin}/home`,
          unsubscribeUrl: `${origin}/api/digest/unsubscribe?token=${encodeURIComponent(unsubToken)}`,
          digest,
        });
        await sendEmail({ to: user.email, ...content });
        await updateUserBillingFields(user.id, {
          digest_email_last_sent_at: new Date().toISOString(),
        });
        sent += 1;
        await sleep(SEND_GAP_MS);
      } catch (error) {
        failed += 1;
        console.error("Watchlist digest send failed for", row.userId, error);
      }
    }
  } catch (error) {
    console.error("Watchlist digest cron failed", error);
    return NextResponse.json(
      { error: "Watchlist digest cron failed", considered, sent, skipped, failed },
      { status: 502 },
    );
  }

  return NextResponse.json({ considered, sent, skipped, failed });
}
