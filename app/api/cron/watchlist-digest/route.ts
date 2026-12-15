import { NextResponse } from "next/server";
import {
  evaluateAccess,
  getBillingUser,
  updateUserBillingFields,
} from "@/lib/billing";
import { monitoredCron, pruneWorkflowLedger } from "@/lib/monitoredCron";
import { claimDelivery } from "@/lib/workflowDelivery";
import { appOrigin } from "@/lib/googleOAuth";
import { mailConfigured, sendEmail, watchlistDigestEmail } from "@/lib/mail";
import {
  buildWatchlistDigest,
  createDigestUnsubscribeToken,
  DIGEST_SEND_COOLDOWN_DAYS,
} from "@/lib/watchlistDigest";
import { streamNonEmptyWatchlists } from "@/lib/watchlistStore";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SEND_GAP_MS = 120;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run(request: Request) {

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
  let deferred = 0;

  try {
    await pruneWorkflowLedger().catch(() => console.warn("workflow_ledger_prune_failed"));
    const edition = new Date(now);
    edition.setUTCDate(edition.getUTCDate() - edition.getUTCDay());
    const week = edition.toISOString().slice(0, 10);
    for await (const row of streamNonEmptyWatchlists()) {
      if (Date.now() - now > 250_000) {
        deferred = 1; // Marker that additional recipients remain.
        break;
      }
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
        const delivery = await claimDelivery("watchlist-digest", week + ":" + user.id);
        if (delivery.state !== "claimed") {
          skipped += 1;
          continue;
        }
        // Preserve the lease on ambiguous provider failures and reuse the same provider key.
        await sendEmail({ to: user.email, ...content, idempotencyKey: "digest-" + week + "-" + user.id });
        await delivery.complete();
        sent += 1;
        await updateUserBillingFields(user.id, {
          digest_email_last_sent_at: new Date().toISOString(),
        });
        await sleep(SEND_GAP_MS);
      } catch {
        failed += 1;
        console.error("Watchlist digest send failed");
      }
    }
  } catch {
    console.error("Watchlist digest cron failed");
    return NextResponse.json(
      { error: "Watchlist digest cron failed", considered, sent, skipped, failed },
      { status: 502 },
    );
  }

  return NextResponse.json({ considered, sent, skipped, failed, deferred });
}

export const GET = monitoredCron("watchlist-digest", run);
