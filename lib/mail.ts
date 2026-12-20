/**
 * Transactional email via Resend (https://resend.com).
 */

import { readFileSync } from "fs";
import { join } from "path";
import { brandLogoUrl } from "@/lib/brandfetch";
import { appOrigin } from "@/lib/googleOAuth";
import type { SignalEmailStock } from "@/lib/watchlistDigest";

const LOGO_CID = "intrisal-logo";
const FONT = "Outfit,'Segoe UI',Arial,sans-serif";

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

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || "there";
}

function brandHeader() {
  const home = escapeHtml(emailLinkOrigin());
  return `<tr><td style="padding:0 0 22px 0;">
    <a href="${home}" style="text-decoration:none;border:0;">
      <img src="cid:${LOGO_CID}" width="52" height="52" alt="Intrisal" style="display:block;border:0;width:52px;height:52px;" />
    </a>
  </td></tr>`;
}

function emailButton(href: string, label: string) {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:#437fe4;color:#ffffff;text-decoration:none;font-family:${FONT};font-weight:650;font-size:15px;line-height:1;padding:14px 22px;border-radius:999px;">${escapeHtml(label)}</a>`;
}

function emailShell(input: { preheader: string; kicker?: string; title: string; body: string; footer?: string }) {
  const origin = emailLinkOrigin();
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700&display=swap" rel="stylesheet" />
</head>
<body style="margin:0;padding:0;background:#050505;color:#f4f7fb;font-family:${FONT};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(input.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#050505;padding:36px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#0b0d12;border:1px solid #2a3140;border-radius:20px;padding:30px 26px;">
          ${brandHeader()}
          ${input.kicker ? `<tr><td style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#8b97ab;padding-bottom:10px;">${escapeHtml(input.kicker)}</td></tr>` : ""}
          <tr><td style="font-size:26px;font-weight:650;letter-spacing:-0.03em;line-height:1.15;color:#f4f7fb;padding-bottom:12px;">${escapeHtml(input.title)}</td></tr>
          ${input.body}
          <tr><td style="font-size:12px;line-height:1.55;color:#8b97ab;padding-top:22px;border-top:1px solid #2a3140;">
            ${input.footer ?? `Educational research signals only. Not investment advice.<br/>
            <a href="${escapeHtml(origin)}/terms" style="color:#c5d0e0;text-decoration:none;">Terms</a>
            &nbsp;·&nbsp;
            <a href="${escapeHtml(origin)}/privacy" style="color:#c5d0e0;text-decoration:none;">Privacy</a>`}
          </td></tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function stockMark(stock: SignalEmailStock) {
  const logo = brandLogoUrl(stock.ticker, 128);
  const initial = escapeHtml((stock.name || stock.ticker).charAt(0).toUpperCase());
  if (!logo) {
    return `<div style="width:40px;height:40px;border-radius:20px;background:#171b24;color:#f4f7fb;font-size:15px;font-weight:700;line-height:40px;text-align:center;">${initial}</div>`;
  }
  return `<img src="${escapeHtml(logo)}" width="40" height="40" alt="${escapeHtml(stock.name)}" style="display:block;width:40px;height:40px;border-radius:20px;border:0;background:#171b24;" />`;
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
      "User-Agent": "Intrisal-mail/1.0",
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

export function welcomeEmail(user: { name: string; email: string }) {
  const first = firstName(user.name);
  const url = emailLinkOrigin() + "/home";
  const subject = "Welcome to Intrisal";
  const intro = "Your account is ready. Start with a stock you follow, then use Intrisal to see how its trend, valuation, and fundamentals fit together.";
  const features = "Compare two stocks side by side, build a watchlist, and open Intrisal on days a watched stock changes signal.";
  const trial = "Explore Intrisal with a 7-day free trial. No credit card required.";
  const text = `Hi ${first},\n\n${intro}\n\n${features}\n\n${trial}\n${url}\n\nThe Intrisal team`;
  const html = emailShell({
    preheader: "Your Intrisal account is ready.",
    title: "Welcome to Intrisal",
    body: `<tr><td style="font-size:15px;line-height:1.6;color:#c5d0e0;padding-bottom:22px;">
      <p style="margin:0 0 12px;">Hi ${escapeHtml(first)},</p>
      <p style="margin:0 0 12px;">${intro}</p>
      <p style="margin:0 0 12px;">${features}</p>
      <p style="margin:0;">${trial}</p>
    </td></tr>
    <tr><td style="padding-bottom:8px;">${emailButton(url, "Open Intrisal")}</td></tr>`,
  });
  return { subject, html, text };
}

export async function sendWelcomeEmail(user: { id?: string; name: string; email: string }) {
  if (!mailConfigured()) {
    console.error("Welcome email skipped because email is not configured");
    return false;
  }
  const content = welcomeEmail(user);
  try {
    await sendEmail({
      to: user.email,
      ...content,
      idempotencyKey: user.id ? "welcome-" + user.id : undefined,
    });
    return true;
  } catch (error) {
    console.error("Welcome email delivery failed", error);
    return false;
  }
}

export function passwordResetEmail(input: { name: string; resetUrl: string }) {
  const first = firstName(input.name);
  const subject = "Reset your Intrisal password";
  const text =
    `Hi ${first},\n\n` +
    `We received a request to reset your Intrisal password.\n\n` +
    `Open this link to choose a new password (expires in 1 hour):\n${input.resetUrl}\n\n` +
    `If you did not ask for this, you can ignore this email.\n\n` +
    `- Intrisal`;
  const html = emailShell({
    preheader: "Choose a new Intrisal password.",
    title: "Reset your password",
    body: `<tr><td style="font-size:15px;line-height:1.6;color:#c5d0e0;padding-bottom:22px;">
      Hi ${escapeHtml(first)}, we received a request to reset the password for your Intrisal account. This link expires in one hour.
    </td></tr>
    <tr><td style="padding-bottom:18px;">${emailButton(input.resetUrl, "Choose a new password")}</td></tr>
    <tr><td style="font-size:13px;line-height:1.5;color:#8b97ab;padding-bottom:8px;">
      If the button does not work, paste this link into your browser:<br/>
      <span style="color:#c5d0e0;word-break:break-all;">${escapeHtml(input.resetUrl)}</span>
    </td></tr>`,
    footer: "If you did not request a password reset, you can ignore this email.",
  });
  return { subject, html, text };
}

export function googleAccountReminderEmail(input: { name: string; loginUrl: string }) {
  const first = firstName(input.name);
  const subject = "Your Intrisal account uses Google sign-in";
  const text =
    `Hi ${first},\n\n` +
    `Someone requested a password reset for your Intrisal account, but this email signs in with Google.\n\n` +
    `Use Continue with Google here:\n${input.loginUrl}\n\n` +
    `If you did not ask for this, you can ignore this email.\n\n` +
    `- Intrisal`;
  const html = emailShell({
    preheader: "Sign in to Intrisal with Google.",
    title: "Use Google to sign in",
    body: `<tr><td style="font-size:15px;line-height:1.6;color:#c5d0e0;padding-bottom:22px;">
      Hi ${escapeHtml(first)}, this Intrisal account uses Google sign-in. Continue with Google to open Intrisal.
    </td></tr>
    <tr><td style="padding-bottom:8px;">${emailButton(input.loginUrl, "Go to sign in")}</td></tr>`,
    footer: "If you did not ask for this, you can ignore this email.",
  });
  return { subject, html, text };
}

function stockDeepLink(ticker: string) {
  return `${emailLinkOrigin()}/home/graph/${encodeURIComponent(ticker)}`;
}

export function watchlistSignalEmail(input: {
  name: string;
  watchlistUrl: string;
  unsubscribeUrl: string;
  stocks: SignalEmailStock[];
}) {
  const first = firstName(input.name);
  const origin = emailLinkOrigin();
  const count = input.stocks.length;
  const subject = count === 1
    ? "1 watchlist stock changed signal today"
    : `${count} watchlist stocks changed signals today`;
  const intro = "These are the stocks that changed signals today. Open Intrisal to see the new signals and why they changed.";

  const text =
    `Hi ${first},\n\n` +
    `${intro}\n\n` +
    input.stocks.map((stock) => `• ${stock.name} (${stock.ticker})`).join("\n") +
    `\n\nSee what changed: ${input.watchlistUrl}\n\n` +
    `Educational research signals only. Not investment advice.\n` +
    `Unsubscribe: ${input.unsubscribeUrl}\n\n` +
    `- Intrisal`;

  const rows = input.stocks.map((stock) => `<tr>
    <td style="background:#12151c;border:1px solid #2a3140;border-radius:14px;padding:12px 14px;">
      <a href="${escapeHtml(stockDeepLink(stock.ticker))}" style="text-decoration:none;color:#f4f7fb;display:block;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td width="40" style="width:40px;vertical-align:middle;padding-right:12px;">${stockMark(stock)}</td>
            <td style="vertical-align:middle;">
              <div style="font-size:15px;font-weight:650;letter-spacing:-0.02em;color:#f4f7fb;">${escapeHtml(stock.name)}</div>
              <div style="font-size:12px;font-weight:650;letter-spacing:0.06em;color:#8b97ab;padding-top:2px;">${escapeHtml(stock.ticker)}</div>
            </td>
            <td style="vertical-align:middle;text-align:right;font-size:12px;font-weight:650;color:#8b97ab;white-space:nowrap;">Signal changed</td>
          </tr>
        </table>
      </a>
    </td>
  </tr>`).join("");

  const html = emailShell({
    preheader: intro,
    kicker: "Watchlist",
    title: count === 1 ? "1 stock changed signal today" : `${count} stocks changed signals today`,
    body: `<tr><td style="font-size:15px;line-height:1.6;color:#c5d0e0;padding-bottom:18px;">
      Hi ${escapeHtml(first)}, ${intro.charAt(0).toLowerCase()}${intro.slice(1)}
    </td></tr>
    <tr><td style="padding-bottom:8px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:0 8px;">
        ${rows}
      </table>
    </td></tr>
    <tr><td style="padding-top:16px;padding-bottom:8px;">${emailButton(input.watchlistUrl, "See what changed")}</td></tr>`,
    footer: `Educational research signals only. Not investment advice.<br/>
      <a href="${escapeHtml(origin)}/terms" style="color:#c5d0e0;text-decoration:none;">Terms</a>
      &nbsp;·&nbsp;
      <a href="${escapeHtml(origin)}/privacy" style="color:#c5d0e0;text-decoration:none;">Privacy</a>
      &nbsp;·&nbsp;
      <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#c5d0e0;text-decoration:none;">Unsubscribe</a>`,
  });

  return { subject, html, text };
}
