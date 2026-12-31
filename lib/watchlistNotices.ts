import { adminData } from "./adminData";
import type { BillingUserRecord } from "./billing";
import { sendEmail } from "./mail";
import { channelsFor, type Channels } from "./settings";
import { buildWatchlistDigest } from "./watchlistDigest";
import { claimDelivery } from "./workflowDelivery";

const day = 86400000;
export async function deliverNotices(user: BillingUserRecord, tickers: string[], date: string, origin: string) {
  if (!user.notification_channels) return;
  const channels = channelsFor(user.notification_channels, !!user.digest_email_opt_in);
  const enabled = (key: keyof Channels) => channels[key].app || channels[key].email;
  const messages: Partial<Record<keyof Channels, string>> = {};
  const symbols = tickers.filter(ticker => /^[A-Z0-9.-]+$/.test(ticker));
  if (!symbols.length) return;
  const ticker = "in.(" + symbols.join(",") + ")";
  const midnight = Date.parse(date);
  const at = (days: number) => new Date(midnight + days * day).toISOString();
  if (enabled("filings")) {
    const filings = await adminData<{ ticker: string; form: string }[]>("edgar_filings", {
      query: { ticker, filing_date: "eq." + date, select: "ticker,form" },
    });
    if (filings.length) messages.filings = "SEC filings · " + filings.map(row => row.ticker + " " + row.form).join(", ");
  }
  if (enabled("dividends")) {
    const events = await adminData<{ ticker: string; payment_date: string }[]>("dividend_announcements", {
      query: { ticker, select: "ticker,payment_date", and: "(detected_at.gte." + at(0) + ",detected_at.lt." + at(1) + ")" },
    });
    if (events.length) messages.dividends = "Dividend announcements · " + events.map(row => row.ticker + " payable " + row.payment_date).join(", ");
  }
  if (enabled("earnings")) {
    const prior = await adminData<{ ticker: string }[]>("edgar_filings", {
      query: { ticker, select: "ticker", form: "in.(10-Q,10-K)", filing_date: "eq." + at(-357).slice(0, 10) },
    });
    if (prior.length) messages.earnings = "Estimated earnings week · " + [...new Set(prior.map(row => row.ticker))].join(", ") +
      " may report next week based on last year’s SEC filing dates.";
  }
  if (enabled("weekly") && new Date(midnight).getUTCDay() === 5) {
    const digest = await buildWatchlistDigest(symbols, 7);
    messages.weekly = digest.changes.length
      ? "Weekly research · " + digest.changes.slice(0, 12).map(row => row.ticker + " " + row.from + " → " + row.to).join(", ")
      : "Weekly research · No signal changes in your watchlist this week.";
  }

  const mail: string[] = [];
  for (const key of Object.keys(messages) as (keyof Channels)[]) {
    const message = messages[key]!;
    if (channels[key].app) {
      await adminData("account_notices", {
        prefer: "resolution=ignore-duplicates,return=minimal",
        body: { user_id: user.id, event_key: date + ":" + key, message },
      });
    }
    if (channels[key].email) mail.push(message);
  }
  if (!mail.length) return;
  const delivery = await claimDelivery("watchlist-digest", "notices:" + date + ":" + user.id);
  if (delivery.state !== "claimed") return;
  const text = mail.join("\n\n") + "\n\nManage email preferences in Settings → Notifications at " + origin + "/home";
  await sendEmail({
    to: user.email, subject: "Intrisal watchlist updates · " + date, text,
    html: "<p>" + text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll("\n", "<br>") + "</p>",
    idempotencyKey: "notices-" + date + "-" + user.id,
  });
  await delivery.complete();
}
