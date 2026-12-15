/**
 * Transactional email via Resend (https://resend.com).
 */

import { readFileSync } from "fs";
import { join } from "path";
import { appOrigin } from "@/lib/googleOAuth";
import {
  formatDigestChangeDate,
  type WatchlistDigest,
} from "@/lib/watchlistDigest";

const LOGO_CID = "intrisal-logo";

/** Public HTTPS origin for links inside emails. */
function emailLinkOrigin() {
  const configured = process.env.EMAIL_ASSET_URL?.trim() || process.env.AUTH_URL?.trim() || appOrigin();
  if (configured && !/localhost|127\.0\.0\.1/i.test(configured)) {
    const withProtocol = /^https?:\/\//i.test(configured) ? configured : `https://${configured}`;
    return withProtocol.replace(/\/+$/, "");
  }
  return "https://www.intrisal.com";
}

function brandLogoAttachment() {
  const filePath = join(process.cwd(), "public", "brand", "intrisal-email-logo.png");
  const content = readFileSync(filePath).toString("base64");
  return {
    filename: "intrisal-logo.png",
    content,
    content_id: LOGO_CID,
  };
}

function brandHeader() {
  const home = escapeHtml(emailLinkOrigin());
  // Inline CID image — baked onto #0a0a0a so it blends with the email card (no nested box).
  return `<tr><td style="padding:0 0 18px 0;">
    <a href="${home}" style="text-decoration:none;border:0;">
      <img src="cid:${LOGO_CID}" width="56" height="56" alt="Intrisal" style="display:block;border:0;width:56px;height:56px;" />
    </a>
  </td></tr>`;
}

export function mailConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim() && appOrigin());
}

export async function sendEmail(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
}) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) {
    throw new Error("Email sending is not configured. Set RESEND_API_KEY and EMAIL_FROM.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json",
      ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
      attachments: [brandLogoAttachment()],
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Could not send email${detail ? ": " + detail.slice(0, 180) : " (HTTP " + response.status + ")"}`,
    );
  }
}

export async function sendWelcomeEmail(user: { name: string; email: string }) {
  if (!mailConfigured()) return;
  const firstName = user.name.trim().split(/\s+/)[0] || "there";
  const url = emailLinkOrigin() + "/pricing";
  const subject = "Welcome to Intrisal";
  const intro = "Your account is ready. Start with a stock you follow, then use Intrisal to see how its trend, valuation, and fundamentals fit together.";
  const features = "Compare two stocks side by side, build a watchlist, and see what changed in your weekly digest.";
  const trial = "Explore Intrisal with a 7-day free trial. No credit card required.";
  const text = `Hi ${firstName},\n\n${intro}\n\n${features}\n\n${trial}\n${url}\n\nThe Intrisal team`;
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#050505;color:#f5f5f5;font-family:Outfit,'Segoe UI',Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 14px;">
      <tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#0a0a0a;border:1px solid #232323;border-radius:16px;padding:24px;">
        ${brandHeader()}
        <tr><td><h1 style="font-size:24px;margin:0 0 14px;">Welcome to Intrisal</h1></td></tr>
        <tr><td style="font-size:15px;line-height:1.55;color:#ccc;">
          <p>Hi ${escapeHtml(firstName)},</p><p>${intro}</p><p>${features}</p><p>${trial}</p>
        </td></tr>
        <tr><td style="padding-top:8px;"><a href="${escapeHtml(url)}" style="display:inline-block;background:#fff;color:#101010;text-decoration:none;font-weight:650;padding:12px 20px;border-radius:999px;">Explore Intrisal</a></td></tr>
      </table></td></tr>
    </table></body></html>`;
  try {
    await sendEmail({ to: user.email, subject, html, text });
  } catch (error) {
    console.error("Welcome email delivery failed", error);
  }
}

export function passwordResetEmail(input: { name: string; resetUrl: string }) {
  const first = input.name.trim().split(/\s+/)[0] || "there";
  const subject = "Reset your Intrisal password";
  const text =
    `Hi ${first},\n\n` +
    `We received a request to reset your Intrisal password.\n\n` +
    `Open this link to choose a new password (expires in 1 hour):\n${input.resetUrl}\n\n` +
    `If you did not ask for this, you can ignore this email.\n\n` +
    `- Intrisal`;
  const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#050505;color:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#050505;padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#0a0a0a;border:1px solid #232323;border-radius:16px;padding:32px 28px;">
          ${brandHeader()}
          <tr><td style="font-size:22px;font-weight:700;letter-spacing:-0.02em;padding-bottom:12px;">Reset your password</td></tr>
          <tr><td style="font-size:15px;line-height:1.55;color:#b5b5b5;padding-bottom:24px;">
            Hi ${escapeHtml(first)}, we received a request to reset the password for your Intrisal account.
            This link expires in one hour.
          </td></tr>
          <tr><td style="padding-bottom:28px;">
            <a href="${escapeHtml(input.resetUrl)}" style="display:inline-block;background:#ffffff;color:#000000;text-decoration:none;font-weight:650;font-size:15px;padding:12px 20px;border-radius:999px;">
              Choose a new password
            </a>
          </td></tr>
          <tr><td style="font-size:13px;line-height:1.5;color:#7d7d7d;">
            If the button does not work, paste this link into your browser:<br/>
            <span style="color:#b5b5b5;word-break:break-all;">${escapeHtml(input.resetUrl)}</span>
          </td></tr>
          <tr><td style="font-size:12px;line-height:1.5;color:#7d7d7d;padding-top:24px;border-top:1px solid #232323;">
            If you did not request a password reset, you can ignore this email.
          </td></tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  return { subject, html, text };
}

export function googleAccountReminderEmail(input: { name: string; loginUrl: string }) {
  const first = input.name.trim().split(/\s+/)[0] || "there";
  const subject = "Your Intrisal account uses Google sign-in";
  const text =
    `Hi ${first},\n\n` +
    `Someone requested a password reset for your Intrisal account, but this email signs in with Google.\n\n` +
    `Use Continue with Google here:\n${input.loginUrl}\n\n` +
    `If you did not ask for this, you can ignore this email.\n\n` +
    `- Intrisal`;
  const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#050505;color:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#050505;padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#0a0a0a;border:1px solid #232323;border-radius:16px;padding:32px 28px;">
          ${brandHeader()}
          <tr><td style="font-size:22px;font-weight:700;letter-spacing:-0.02em;padding-bottom:12px;">Use Google to sign in</td></tr>
          <tr><td style="font-size:15px;line-height:1.55;color:#b5b5b5;padding-bottom:24px;">
            Hi ${escapeHtml(first)}, this Intrisal account does not use a password. Sign in with Google instead.
          </td></tr>
          <tr><td style="padding-bottom:20px;">
            <a href="${escapeHtml(input.loginUrl)}" style="display:inline-block;background:#ffffff;color:#000000;text-decoration:none;font-weight:650;font-size:15px;padding:12px 20px;border-radius:999px;">
              Go to sign in
            </a>
          </td></tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  return { subject, html, text };
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function signalPillStyle(signal: string) {
  if (signal === "Sell") {
    return "background:#2a1210;color:#ff8c7c;border:1px solid #5a2a24;";
  }
  if (signal === "Hold") {
    return "background:#1a1a1a;color:#b5b5b5;border:1px solid #333333;";
  }
  // Buy / Strong Buy
  return "background:#0d241c;color:#65d29f;border:1px solid #1f4a38;";
}

function signalPill(signal: string) {
  return `<span style="display:inline-block;padding:4px 9px;border-radius:999px;font-size:12px;font-weight:650;letter-spacing:-0.01em;line-height:1.2;white-space:nowrap;${signalPillStyle(signal)}">${escapeHtml(signal)}</span>`;
}

function stockDeepLink(ticker: string) {
  return `${emailLinkOrigin()}/home/graph/${encodeURIComponent(ticker)}`;
}

export function watchlistDigestEmail(input: {
  name: string;
  homeUrl: string;
  unsubscribeUrl: string;
  digest: WatchlistDigest;
}) {
  const first = input.name.trim().split(/\s+/)[0] || "there";
  const origin = emailLinkOrigin();
  const homeUrl = input.homeUrl || `${origin}/home`;
  const watchlistUrl = `${origin}/mystocks/watchlist`;
  const changeCount = input.digest.changes.length;
  const quiet = input.digest.quietWeek;
  const subject = quiet
    ? "Quiet week on your Intrisal watchlist"
    : `${changeCount} signal change${changeCount === 1 ? "" : "s"} on your Intrisal watchlist`;

  const changeLines = input.digest.changes.map(
    (row) =>
      `${row.ticker} · ${row.from} → ${row.to} · ${formatDigestChangeDate(row.date)}\n  ${row.reasons.join(" ")}`,
  );
  const currentLines = input.digest.currentSignals.map(
    (row) => `${row.ticker} · ${row.signal}`,
  );

  const bodyText = quiet
    ? changeLines.length
      ? ""
      : currentLines.length
        ? `Current signals on your watchlist:\n${currentLines.map((l) => `• ${l}`).join("\n")}\n\n`
        : "No signal changes this week on your watchlist.\n\n"
    : `Signal changes in the last 7 days:\n${changeLines.map((l) => `• ${l}`).join("\n")}\n\n`;

  const text =
    `Hi ${first},\n\n` +
    (quiet
      ? `Quiet week on your Intrisal watchlist (${input.digest.tickerCount} name${input.digest.tickerCount === 1 ? "" : "s"}).\n\n`
      : `Here is what changed on your Intrisal watchlist this week.\n\n`) +
    bodyText +
    `Open platform: ${homeUrl}\n` +
    `Watchlist: ${watchlistUrl}\n\n` +
    `Educational research signals only. Not investment advice.\n` +
    `Unsubscribe: ${input.unsubscribeUrl}\n\n` +
    `- Intrisal`;

  const listHtml = quiet
    ? input.digest.currentSignals.length
      ? `<tr><td style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#7d7d7d;padding:4px 0 12px;">Current signals</td></tr>
          <tr><td style="padding-bottom:8px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:0 8px;">
              ${input.digest.currentSignals
                .slice(0, 8)
                .map(
                  (row) => `<tr>
                <td style="background:#111111;border:1px solid #232323;border-radius:12px;padding:12px 14px;">
                  <a href="${escapeHtml(stockDeepLink(row.ticker))}" style="text-decoration:none;color:#f5f5f5;display:block;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="vertical-align:middle;">
                          <div style="font-size:15px;font-weight:700;letter-spacing:-0.02em;">${escapeHtml(row.ticker)}</div>
                          <div style="font-size:12px;color:#7d7d7d;padding-top:2px;">${escapeHtml(row.name)}</div>
                        </td>
                        <td style="vertical-align:middle;text-align:right;">${signalPill(row.signal)}</td>
                      </tr>
                    </table>
                  </a>
                </td>
              </tr>`,
                )
                .join("")}
            </table>
          </td></tr>`
      : `<tr><td style="font-size:15px;line-height:1.55;color:#b5b5b5;padding:8px 0 20px;">No signal changes this week on your watchlist.</td></tr>`
    : `<tr><td style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#7d7d7d;padding:4px 0 12px;">Signal changes</td></tr>
          <tr><td style="padding-bottom:8px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:0 8px;">
              ${input.digest.changes
                .slice(0, 8)
                .map(
                  (row) => `<tr>
                <td style="background:#111111;border:1px solid #232323;border-radius:12px;padding:12px 14px;">
                  <a href="${escapeHtml(stockDeepLink(row.ticker))}" style="text-decoration:none;color:#f5f5f5;display:block;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="vertical-align:middle;padding-bottom:10px;" colspan="2">
                          <div style="font-size:15px;font-weight:700;letter-spacing:-0.02em;">${escapeHtml(row.ticker)}</div>
                          <div style="font-size:12px;color:#7d7d7d;padding-top:2px;">${escapeHtml(row.name)} · ${escapeHtml(formatDigestChangeDate(row.date))}</div>
                        </td>
                      </tr>
                      <tr>
                        <td style="vertical-align:middle;">
                          ${signalPill(row.from)}
                          <span style="display:inline-block;padding:0 8px;color:#7d7d7d;font-size:13px;">→</span>
                          ${signalPill(row.to)}
                        </td>
                        <td style="vertical-align:middle;text-align:right;font-size:12px;color:#7d7d7d;white-space:nowrap;">View →</td>
                      </tr>
                      <tr><td colspan="2" style="padding-top:9px;font-size:13px;line-height:1.45;color:#b5b5b5;">${escapeHtml(row.reasons.join(" "))}</td></tr>
                    </table>
                  </a>
                </td>
              </tr>`,
                )
                .join("")}
            </table>
          </td></tr>`;

  const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#050505;color:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#050505;padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#0a0a0a;border:1px solid #232323;border-radius:18px;padding:32px 28px;">
          ${brandHeader()}
          <tr><td style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#7d7d7d;padding-bottom:10px;">Weekly Digest</td></tr>
          <tr><td style="font-size:24px;font-weight:700;letter-spacing:-0.03em;line-height:1.2;padding-bottom:10px;">${
            quiet ? "Quiet week on your watchlist" : `${changeCount} signal change${changeCount === 1 ? "" : "s"} this week`
          }</td></tr>
          <tr><td style="font-size:15px;line-height:1.55;color:#b5b5b5;padding-bottom:22px;">
            Hi ${escapeHtml(first)}, ${
              quiet
                ? `no rule-based flips hit your ${input.digest.tickerCount} watched name${input.digest.tickerCount === 1 ? "" : "s"} in the last 7 days.`
                : `here are the rule-based flips on names you already watch.`
            }
          </td></tr>
          ${listHtml}
          <tr><td style="padding-top:18px;padding-bottom:12px;">
            <a href="${escapeHtml(homeUrl)}" style="display:inline-block;background:#ffffff;color:#000000;text-decoration:none;font-weight:700;font-size:15px;padding:13px 22px;border-radius:999px;">
              Open platform
            </a>
          </td></tr>
          <tr><td style="padding-bottom:24px;">
            <a href="${escapeHtml(watchlistUrl)}" style="display:inline-block;color:#b5b5b5;text-decoration:none;font-size:13px;font-weight:600;">
              Or jump to your watchlist →
            </a>
          </td></tr>
          <tr><td style="font-size:12px;line-height:1.55;color:#7d7d7d;padding-top:18px;border-top:1px solid #232323;">
            Educational research signals only. Not investment advice.<br/>
            <a href="${escapeHtml(origin)}/terms" style="color:#b5b5b5;text-decoration:none;">Terms</a>
            &nbsp;·&nbsp;
            <a href="${escapeHtml(origin)}/privacy" style="color:#b5b5b5;text-decoration:none;">Privacy</a>
            &nbsp;·&nbsp;
            <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#b5b5b5;text-decoration:none;">Unsubscribe</a>
          </td></tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}
