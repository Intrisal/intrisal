/**
 * Transactional email via Resend (https://resend.com).
 */

import { readFileSync } from "fs";
import { join } from "path";
import { brandLogoUrl } from "@/lib/brandfetch";
import { appOrigin } from "@/lib/googleOAuth";
import { PLAN_PRICING, type BillingPlan } from "@/lib/stripe";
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

const INK = "#14161a";
const BODY = "#4a4f58";
const MUTED = "#7c808a";
const GOLD = "#e6ad24";
const LINE = "#ebe5d8";

function emailButton(href: string, label: string) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" class="btn"><tr>
    <td align="center" bgcolor="${GOLD}" style="background:${GOLD};border-radius:12px;">
      <a href="${escapeHtml(href)}" style="display:block;padding:16px 30px;font-family:${FONT};font-size:16px;font-weight:700;line-height:1;color:${INK};text-decoration:none;">${escapeHtml(label)}&nbsp;&rarr;</a>
    </td>
  </tr></table>`;
}

function paragraph(html: string, gap = 16) {
  return `<p style="margin:0 0 ${gap}px;font-size:16px;line-height:1.65;color:${BODY};">${html}</p>`;
}

function footerLink(href: string, label: string) {
  return `<a href="${escapeHtml(href)}" style="color:${MUTED};text-decoration:underline;">${label}</a>`;
}

function legalLinks(extra = "") {
  const origin = emailLinkOrigin();
  return `${footerLink(origin + "/terms", "Terms")}&nbsp;&nbsp;&middot;&nbsp;&nbsp;${footerLink(origin + "/privacy", "Privacy")}${extra}`;
}

/** Shared layout for every email: a card on white. Tables and inline styles, because Gmail drops most else. */
function emailShell(input: {
  preheader: string;
  kicker: string;
  title: string;
  subtitle?: string;
  body: string;
  note?: string;
  links?: string;
}) {
  const home = escapeHtml(emailLinkOrigin());
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    @media only screen and (max-width:480px) {
      .outer { padding:12px 8px !important; }
      .pad { padding-left:22px !important; padding-right:22px !important; }
      .title { font-size:27px !important; }
      .btn { width:100% !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#ffffff;font-family:${FONT};-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(input.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="background:#ffffff;">
    <tr><td align="center" class="outer" style="padding:36px 16px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;font-family:${FONT};text-align:left;">
        <tr><td class="pad" bgcolor="#0a0a0a" style="background:#0a0a0a;border-radius:20px 20px 0 0;padding:26px 36px 34px;">
          <a href="${home}" style="text-decoration:none;">
            <table role="presentation" cellspacing="0" cellpadding="0"><tr>
              <td style="padding-right:8px;"><img src="cid:${LOGO_CID}" width="44" height="44" alt="" style="display:block;border:0;width:44px;height:44px;margin-left:-8px;" /></td>
              <td style="font-size:19px;font-weight:600;letter-spacing:-0.01em;color:#fff9ec;">Intrisal</td>
            </tr></table>
          </a>
          <div style="padding-top:30px;font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#f2bd5c;">${escapeHtml(input.kicker)}</div>
          <h1 class="title" style="margin:10px 0 0;font-size:32px;font-weight:600;line-height:1.15;letter-spacing:-0.025em;color:#ffffff;">${escapeHtml(input.title)}</h1>
          ${input.subtitle ? `<div style="padding-top:12px;font-size:16px;line-height:1.55;color:#b9bbc1;">${escapeHtml(input.subtitle)}</div>` : ""}
        </td></tr>
        <tr><td bgcolor="${GOLD}" height="4" style="background:${GOLD};height:4px;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td class="pad" bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${LINE};border-top:0;border-radius:0 0 20px 20px;padding:32px 36px 36px;">
          ${input.body}
        </td></tr>
        <tr><td class="pad" style="padding:22px 36px 0;text-align:center;font-size:12px;line-height:1.7;color:${MUTED};">
          ${input.note ? `${escapeHtml(input.note)}<br/>` : ""}${input.links ?? legalLinks()}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function stockMark(stock: SignalEmailStock) {
  const logo = brandLogoUrl(stock.ticker, 128);
  const initial = escapeHtml((stock.name || stock.ticker).charAt(0).toUpperCase());
  if (!logo) {
    return `<div style="width:44px;height:44px;border-radius:22px;background:#f4f1ea;color:${INK};font-size:17px;font-weight:700;line-height:44px;text-align:center;">${initial}</div>`;
  }
  return `<img src="${escapeHtml(logo)}" width="44" height="44" alt="" style="display:block;width:44px;height:44px;border-radius:22px;border:1px solid ${LINE};background:#ffffff;" />`;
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
  headers?: Record<string, string>;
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
      ...(input.headers ? { headers: input.headers } : {}),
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
  const steps = [
    ["Follow a stock", "See how its trend, valuation and fundamentals fit together."],
    ["Compare two side by side", "Put companies on the same chart before you decide what to research."],
    ["Build a watchlist", "We email you on days a watched stock changes signal."],
  ].map(([title, detail], index) => `<tr>
    <td width="46" style="width:46px;vertical-align:top;padding:0 0 18px;">
      <div style="width:32px;height:32px;border-radius:16px;background:#fbf0d3;color:#8a6310;font-size:14px;font-weight:700;line-height:32px;text-align:center;">${index + 1}</div>
    </td>
    <td style="vertical-align:top;padding:0 0 18px;">
      <div style="font-size:16px;font-weight:600;color:${INK};">${title}</div>
      <div style="font-size:14px;line-height:1.55;color:${MUTED};padding-top:3px;">${detail}</div>
    </td>
  </tr>`).join("");
  const html = emailShell({
    preheader: "Your Intrisal account is ready.",
    kicker: "Welcome",
    title: "Welcome to Intrisal",
    subtitle: "Your account is ready. Start with a stock you already follow.",
    body: `${paragraph(`Hi ${escapeHtml(first)}, here is a good way to get started.`, 22)}
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${steps}</table>
      <div style="margin:4px 0 24px;padding:14px 18px;background:#faf7f0;border:1px solid ${LINE};border-radius:12px;font-size:14px;line-height:1.55;color:${BODY};">${trial}</div>
      ${emailButton(url, "Open Intrisal")}`,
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
    kicker: "Account security",
    title: "Reset your password",
    body: `${paragraph(`Hi ${escapeHtml(first)}, we received a request to reset the password for your Intrisal account. This link expires in one hour.`, 24)}
      ${emailButton(input.resetUrl, "Choose a new password")}
      <div style="margin-top:28px;padding-top:18px;border-top:1px solid ${LINE};font-size:13px;line-height:1.6;color:${MUTED};">
        If the button does not work, paste this link into your browser:<br/>
        <a href="${escapeHtml(input.resetUrl)}" style="color:${BODY};word-break:break-all;">${escapeHtml(input.resetUrl)}</a>
      </div>`,
    note: "If you did not request a password reset, you can ignore this email.",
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
    kicker: "Account security",
    title: "Use Google to sign in",
    body: `${paragraph(`Hi ${escapeHtml(first)}, this Intrisal account uses Google sign-in, so there is no password to reset. Continue with Google to open Intrisal.`, 24)}
      ${emailButton(input.loginUrl, "Go to sign in")}`,
    note: "If you did not ask for this, you can ignore this email.",
  });
  return { subject, html, text };
}

/** "Friday, January 2" on the New York calendar. */
function formatDay(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric",
  }).format(new Date(value));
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
    <td style="border:1px solid ${LINE};border-radius:14px;padding:14px 16px;">
      <a href="${escapeHtml(stockDeepLink(stock.ticker))}" style="text-decoration:none;color:${INK};display:block;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
          <td width="44" style="width:44px;vertical-align:middle;padding-right:14px;">${stockMark(stock)}</td>
          <td style="vertical-align:middle;">
            <div style="font-size:16px;font-weight:600;color:${INK};">${escapeHtml(stock.name)}</div>
            <div style="font-size:13px;color:${MUTED};padding-top:3px;"><span style="font-weight:700;letter-spacing:0.04em;">${escapeHtml(stock.ticker)}</span>&nbsp;&nbsp;&middot;&nbsp;&nbsp;Signal changed</div>
          </td>
          <td width="20" style="width:20px;vertical-align:middle;text-align:right;font-size:18px;color:#b8860b;">&rarr;</td>
        </tr></table>
      </a>
    </td>
  </tr>`).join("");

  const html = emailShell({
    preheader: input.stocks.map((stock) => stock.name).join(", ") + ": see what changed.",
    kicker: "Watchlist",
    title: count === 1 ? "1 stock changed signal today" : `${count} stocks changed signals today`,
    body: `${paragraph(`Hi ${escapeHtml(first)}, ${intro.charAt(0).toLowerCase()}${intro.slice(1)}`, 14)}
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:0 10px;margin-bottom:16px;">${rows}</table>
      ${emailButton(input.watchlistUrl, "See what changed")}`,
    note: "Educational research signals only. Not investment advice.",
    links: legalLinks(`&nbsp;&nbsp;&middot;&nbsp;&nbsp;${footerLink(input.unsubscribeUrl, "Unsubscribe")}`),
  });

  return { subject, html, text };
}

export function accountCodeEmail(input: { code: string; purpose: string }) {
  const subject = "Intrisal verification code";
  const text = `Your Intrisal code for ${input.purpose} is ${input.code}. It expires in 10 minutes. Never share this code.`;
  const html = emailShell({
    preheader: "Your code expires in 10 minutes.",
    kicker: "Account security",
    title: "Your verification code",
    body: `${paragraph(`Enter this code to confirm your ${escapeHtml(input.purpose)}.`, 20)}
      <div style="padding:22px 12px;background:#faf7f0;border:1px solid ${LINE};border-radius:14px;text-align:center;font-size:38px;font-weight:700;letter-spacing:0.28em;color:${INK};">${escapeHtml(input.code)}</div>
      <div style="padding-top:18px;font-size:14px;line-height:1.6;color:${MUTED};">It expires in 10 minutes. Never share this code.</div>`,
    note: "If you did not request this code, you can ignore this email.",
  });
  return { subject, html, text };
}

export function watchlistNoticesEmail(input: { date: string; messages: string[]; origin: string }) {
  const subject = "Intrisal watchlist updates · " + input.date;
  const url = input.origin + "/home";
  const text = input.messages.join("\n\n") + "\n\nManage email preferences in Settings → Notifications at " + url;
  // Each message is "Heading · item, item".
  const sections = input.messages.map((message) => {
    const [heading, ...rest] = message.split(" · ");
    const items = rest.join(" · ").split(", ").map((item) =>
      `<div style="padding:11px 0;border-top:1px solid ${LINE};font-size:15px;color:${INK};">${escapeHtml(item)}</div>`).join("");
    return `<div style="margin-bottom:26px;">
      <div style="padding-bottom:10px;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#8a6310;">${escapeHtml(heading!)}</div>
      ${items}
    </div>`;
  }).join("");
  const html = emailShell({
    preheader: input.messages.join(" · ").slice(0, 120),
    kicker: "Watchlist",
    title: "Your watchlist updates",
    subtitle: formatDay(input.date + "T12:00:00Z"),
    body: `${sections}${emailButton(url, "Open Intrisal")}`,
    note: "Manage email preferences in Settings → Notifications.",
  });
  return { subject, html, text };
}

export function trialEndingEmail(input: {
  name: string;
  kind: "choose-plan" | "first-charge";
  endsAt: string;
  daysLeft: number;
  plan: BillingPlan | null;
  origin: string;
}) {
  const first = firstName(input.name);
  const date = formatDay(input.endsAt);
  const { monthly, yearly } = PLAN_PRICING;
  const left = input.daysLeft <= 1 ? "1 day left" : `${input.daysLeft} days left`;

  if (input.kind === "first-charge") {
    const plan = input.plan ? PLAN_PRICING[input.plan] : null;
    const charge = plan
      ? `Your card will be charged $${plan.amountUsd} for the ${plan.name.toLowerCase()} plan on ${date}.`
      : `Your paid plan starts and your card will be charged on ${date}.`;
    const change = "To change or cancel your plan before then, open Settings → Billing.";
    const url = input.origin + "/home";
    return {
      subject: `Your Intrisal free trial ends ${date}`,
      text: `Hi ${first},\n\n${charge}\n\n${change}\n${url}\n\n- Intrisal`,
      html: emailShell({
        preheader: charge,
        kicker: "Free trial",
        title: `${left} in your free trial`,
        subtitle: "Your plan continues automatically, so there is nothing you need to do.",
        body: `${paragraph(`Hi ${escapeHtml(first)}, ${charge.charAt(0).toLowerCase()}${charge.slice(1)}`)}
          ${paragraph(change, 24)}
          ${emailButton(url, "Open Intrisal")}`,
        note: "You are receiving this because your free trial is ending.",
      }),
    };
  }

  const url = input.origin + "/pricing";
  const lead = `Your free trial ends on ${date}. Choose a plan to keep your research, signals and watchlist tools.`;
  const planCard = (name: string, price: string, per: string, detail: string, featured: boolean) =>
    `<td width="50%" style="width:50%;vertical-align:top;border:${featured ? `2px solid ${GOLD}` : `1px solid ${LINE}`};background:${featured ? "#fdf8ea" : "#ffffff"};border-radius:14px;padding:16px;">
      <div style="font-size:13px;font-weight:700;color:${MUTED};">${name}</div>
      <div style="padding-top:6px;font-size:26px;font-weight:700;color:${INK};white-space:nowrap;">${price}<span style="font-size:13px;font-weight:500;color:${MUTED};">/${per}</span></div>
      <div style="padding-top:4px;font-size:12px;line-height:1.5;color:${MUTED};">${detail}</div>
    </td>`;
  return {
    subject: `Your Intrisal free trial ends ${date}`,
    text: `Hi ${first},\n\n${lead}\n\nMonthly: $${monthly.amountUsd}/month\nYearly: $${yearly.amountUsd}/year (save ${yearly.discountPercent}%)\n\nChoose a plan: ${url}\n\nNo card is on file, so you will not be charged unless you subscribe.\n\n- Intrisal`,
    html: emailShell({
      preheader: lead,
      kicker: "Free trial",
      title: `${left} in your free trial`,
      subtitle: `It ends on ${date}.`,
      body: `${paragraph(`Hi ${escapeHtml(first)}, choose a plan to keep your research, signals and watchlist tools.`, 20)}
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:8px 0;margin:0 -8px 24px;width:calc(100% + 16px);"><tr>
          ${planCard("Monthly", "$" + monthly.amountUsd, monthly.intervalLabel, "Billed every month", false)}
          ${planCard("Yearly", "$" + yearly.amountUsd, yearly.intervalLabel, `Save ${yearly.discountPercent}% over monthly`, true)}
        </tr></table>
        ${emailButton(url, "Choose a plan")}
        <div style="padding-top:18px;font-size:13px;line-height:1.6;color:${MUTED};">No card is on file, so you will not be charged unless you subscribe.</div>`,
      note: "You are receiving this because your free trial is ending.",
    }),
  };
}

/** One-off "What's new" announcement. Edit the feature list for the next one. */
export function productUpdateEmail(input: { name: string; origin: string; unsubscribeUrl: string }) {
  const first = firstName(input.name);
  const subject = "What's new in Intrisal: screenshot import, deposit planning and more";
  const features = [
    ["Holdings", "Import your portfolio from a screenshot", "Upload a screenshot of your brokerage account, or a CSV, and review your positions before saving. Holdings are stored encrypted on your account.", "/holdings", "Import holdings"],
    ["Action Plan", "Plan your next deposit", "Enter the amount you are adding and see how it splits across your targets, then add the buys to your holdings.", "/holdings", "Open Holdings"],
    ["Research", "Follow investor portfolios", "See what well-known investors and funds reported in their SEC 13F filings, and what changed from one quarter to the next.", "/research", "Explore portfolios"],
    ["Simulation", "Compare against the market", "Put your simulated portfolio next to a market benchmark and see the difference over time.", "/simulation", "Run a simulation"],
  ] as const;
  const cards = features.map(([tag, title, detail, path, link]) => `<div style="margin-bottom:14px;padding:20px 22px;border:1px solid ${LINE};border-radius:14px;">
    <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#8a6310;">${tag}</div>
    <div style="padding-top:8px;font-size:19px;font-weight:600;line-height:1.3;color:${INK};">${title}</div>
    <div style="padding-top:8px;font-size:15px;line-height:1.6;color:${BODY};">${detail}</div>
    <a href="${escapeHtml(input.origin + path)}" style="display:inline-block;padding-top:12px;font-size:14px;font-weight:700;color:#8a6310;text-decoration:none;">${link}&nbsp;&rarr;</a>
  </div>`).join("");
  const text = `Hi ${first},\n\nHere is what we have added in the past two weeks.\n\n` +
    features.map(([, title, detail, path]) => `${title}\n${detail}\n${input.origin}${path}`).join("\n\n") +
    `\n\nUnsubscribe from product updates: ${input.unsubscribeUrl}\n\n- Intrisal`;
  const html = emailShell({
    preheader: "Screenshot import, deposit planning, investor portfolios and benchmarks.",
    kicker: "What's new",
    title: "Four new ways to research with Intrisal",
    subtitle: "The biggest additions from the past two weeks.",
    body: `${paragraph(`Hi ${escapeHtml(first)}, here is what we have added.`, 22)}${cards}
      <div style="padding-top:12px;">${emailButton(input.origin + "/home", "Open Intrisal")}</div>`,
    note: "Educational research only. Not investment advice.",
    links: legalLinks(`&nbsp;&nbsp;&middot;&nbsp;&nbsp;${footerLink(input.unsubscribeUrl, "Unsubscribe")}`),
  });
  return { subject, html, text };
}
