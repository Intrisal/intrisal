import { adminData } from "./adminData";
import type { BillingUserRecord } from "./billing";
import { sendEmail, watchlistNoticesEmail } from "./mail";
import { channelsFor, type Channels } from "./settings";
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
  await sendEmail({
    to: user.email, ...watchlistNoticesEmail({ date, messages: mail, origin }),
    idempotencyKey: "notices-" + date + "-" + user.id,
  });
  await delivery.complete();
}
