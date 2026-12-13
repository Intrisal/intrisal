"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fmt } from "@/lib/market";
import {
  SIM_DCA_LABELS,
  type PortfolioPath,
  type SignalFollowResult,
  type SignalFollowRule,
  type SimDcaCadence,
  type SimHolding,
  type SimRange,
} from "@/lib/portfolioSim";

type AspectMode = "wide" | "tall";

export type SimReceiptData = {
  capital: number;
  dcaAmount?: number;
  dcaCadence?: SimDcaCadence;
  totalContributed?: number;
  range: SimRange;
  holdings: SimHolding[];
  path: PortfolioPath;
  showSpy: boolean;
  spyValues: number[] | null;
  spyStats: Pick<PortfolioPath, "endValue" | "difference" | "cagr" | "years"> | null;
  followSignals: boolean;
  signalFollow: SignalFollowResult | null;
  signalRule?: SignalFollowRule;
};

const DATE_FMT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const MONTH_FMT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});

function shortDate(iso: string) {
  return DATE_FMT.format(new Date(iso + "T00:00:00Z"));
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawReceiptCanvas(
  canvas: HTMLCanvasElement,
  data: SimReceiptData,
  aspect: AspectMode,
) {
  const wide = aspect === "wide";
  const W = wide ? 1200 : 1080;
  const H = wide ? 675 : 1920;
  const dpr = 2;
  canvas.width = W * dpr;
  canvas.height = H * dpr;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(dpr, dpr);

  // Background — deep Intrisal obsidian with subtle top-left radial glow.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0b0d12");
  bg.addColorStop(0.55, "#0e1118");
  bg.addColorStop(1, "#090b10");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.18, H * 0.12, 20, W * 0.18, H * 0.12, W * 0.65);
  glow.addColorStop(0, "rgba(74, 222, 128, 0.08)");
  glow.addColorStop(0.5, "rgba(255, 255, 255, 0.025)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const pad = wide ? 56 : 72;
  const innerW = W - pad * 2;

  // Outer hairline frame.
  roundRect(ctx, 20, 20, W - 40, H - 40, wide ? 24 : 34);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const scale = (data.capital > 0 ? data.capital : 100) / 100;
  const hasDca = Boolean(data.dcaAmount && data.dcaAmount > 0 && data.totalContributed && data.totalContributed > data.capital);
  const basis = hasDca && data.totalContributed ? data.totalContributed : data.capital;
  const endPortfolio = data.path.endValue * scale;
  const diffPortfolio = endPortfolio - basis;
  const retPct = basis > 0 ? (diffPortfolio / basis) * 100 : 0;
  const cagrPct = data.path.cagr * 100;

  const showSignal = Boolean(data.followSignals && data.signalFollow && data.signalFollow.values.length === data.path.values.length);
  const showSpy = Boolean(data.showSpy && data.spyValues && data.spyValues.length === data.path.values.length && data.spyStats);

  const sigEnd = showSignal && data.signalFollow ? data.signalFollow.endValue * scale : null;
  const sigDiff = sigEnd != null ? sigEnd - basis : null;
  const sigRetPct = sigDiff != null && basis > 0 ? (sigDiff / basis) * 100 : null;
  const spyEnd = showSpy && data.spyStats ? data.spyStats.endValue * scale : null;

  const firstDate = data.path.dates[0] ?? "";
  const lastDate = data.path.dates.at(-1) ?? "";
  const spanLabel = firstDate && lastDate
    ? `${MONTH_FMT.format(new Date(firstDate + "T00:00:00Z"))} – ${MONTH_FMT.format(new Date(lastDate + "T00:00:00Z"))} · ${data.range}`
    : data.range;

  // Header row: Intrisal wordmark + badge + date range.
  let y = pad;
  ctx.fillStyle = "#f4f5f7";
  ctx.font = `600 ${wide ? 30 : 42}px "Outfit", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Intrisal", pad, y + (wide ? 14 : 20));

  // Pill badge next to wordmark.
  const pillText = showSignal ? "SIGNAL SIMULATION RECEIPT" : "SIMULATION RECEIPT";
  ctx.font = `600 ${wide ? 12 : 16}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const pillW = ctx.measureText(pillText).width + (wide ? 24 : 34);
  const pillH = wide ? 26 : 36;
  const pillX = pad + (wide ? 120 : 170);
  const pillY = y + (wide ? 1 : 2);
  roundRect(ctx, pillX, pillY, pillW, pillH, 999);
  ctx.fillStyle = showSignal ? "rgba(74, 222, 128, 0.14)" : "rgba(255, 255, 255, 0.07)";
  ctx.fill();
  ctx.strokeStyle = showSignal ? "rgba(74, 222, 128, 0.36)" : "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = showSignal ? "#6ee7b7" : "#d4d8e1";
  ctx.fillText(pillText, pillX + (wide ? 12 : 17), pillY + pillH / 2 + 0.5);

  ctx.textAlign = "right";
  ctx.fillStyle = "#949ba8";
  ctx.font = `500 ${wide ? 16 : 22}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText(spanLabel, W - pad, y + (wide ? 14 : 20));
  ctx.textAlign = "left";

  // Hero metrics block.
  y += wide ? 56 : 96;
  const primaryValue = showSignal && sigEnd != null ? sigEnd : endPortfolio;
  const primaryRet = showSignal && sigRetPct != null ? sigRetPct : retPct;
  const primaryDiff = showSignal && sigDiff != null ? sigDiff : diffPortfolio;
  const primaryCagr = showSignal && data.signalFollow ? data.signalFollow.cagr * 100 : cagrPct;
  const primaryLabel = showSignal ? "Signal-Follow Ending Value" : "Simulated Portfolio Value";

  ctx.fillStyle = "#8d95a5";
  ctx.font = `600 ${wide ? 13 : 20}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText(primaryLabel.toUpperCase(), pad, y);

  y += wide ? 44 : 68;
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 ${wide ? 54 : 84}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText("$" + fmt(primaryValue, 2), pad, y);

  const isUp = primaryDiff >= 0;
  const tone = isUp ? "#4ade80" : "#f87171";
  const sign = isUp ? "+" : "−";
  const statLine = `${sign}$${fmt(Math.abs(primaryDiff), 2)} (${primaryRet >= 0 ? "+" : ""}${fmt(primaryRet, 1)}%)   ·   CAGR ${primaryCagr >= 0 ? "+" : ""}${fmt(primaryCagr, 2)}%`;

  if (wide) {
    // Right-side secondary comparison chips in wide mode.
    const badges: { label: string; value: string; color: string }[] = [
      hasDca
        ? {
          label: `DCA +$${fmt(data.dcaAmount!, 0)}${SIM_DCA_LABELS[data.dcaCadence ?? "monthly"]}`,
          value: "$" + fmt(basis, 0) + " in",
          color: "#e5e7eb",
        }
        : { label: "STARTING", value: "$" + fmt(data.capital, 0), color: "#e5e7eb" },
    ];
    if (showSignal) {
      const vsBh = primaryValue - endPortfolio;
      badges.push({
        label: "VS BUY & HOLD",
        value: `${vsBh >= 0 ? "+" : "−"}$${fmt(Math.abs(vsBh), 0)}`,
        color: vsBh >= 0 ? "#4ade80" : "#f87171",
      });
    }
    if (showSpy && spyEnd != null) {
      const vsSpy = primaryValue - spyEnd;
      badges.push({
        label: "VS SPY",
        value: `${vsSpy >= 0 ? "+" : "−"}$${fmt(Math.abs(vsSpy), 0)}`,
        color: vsSpy >= 0 ? "#4ade80" : "#f87171",
      });
    }
    let rx = W - pad;
    for (let i = badges.length - 1; i >= 0; i--) {
      const b = badges[i]!;
      ctx.font = `700 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      const vw = ctx.measureText(b.value).width;
      ctx.font = `600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      const lw = ctx.measureText(b.label).width;
      const boxW = Math.max(vw, lw) + 32;
      const boxH = 62;
      const bx = rx - boxW;
      const by = y - 34;
      roundRect(ctx, bx, by, boxW, boxH, 14);
      ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#8d95a5";
      ctx.font = `600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(b.label, bx + 16, by + 20);
      ctx.fillStyle = b.color;
      ctx.font = `700 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(b.value, bx + 16, by + 44);
      rx = bx - 12;
    }
  }

  y += wide ? 34 : 58;
  ctx.fillStyle = tone;
  ctx.font = `600 ${wide ? 19 : 28}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText(statLine, pad, y);

  if (!wide) {
    // Tall mode comparison strip.
    y += 46;
    const cards: { label: string; value: string; color: string }[] = [
      { label: "STARTING CAPITAL", value: "$" + fmt(data.capital, 0), color: "#f3f4f6" },
    ];
    if (showSignal) {
      const vsBh = primaryValue - endPortfolio;
      cards.push({
        label: "VS BUY & HOLD",
        value: `${vsBh >= 0 ? "+" : "−"}$${fmt(Math.abs(vsBh), 0)}`,
        color: vsBh >= 0 ? "#4ade80" : "#f87171",
      });
    }
    if (showSpy && spyEnd != null) {
      const vsSpy = primaryValue - spyEnd;
      cards.push({
        label: "VS S&P 500 (SPY)",
        value: `${vsSpy >= 0 ? "+" : "−"}$${fmt(Math.abs(vsSpy), 0)}`,
        color: vsSpy >= 0 ? "#4ade80" : "#f87171",
      });
    }
    const gap = 16;
    const cardW = (innerW - gap * (cards.length - 1)) / cards.length;
    const cardH = 108;
    cards.forEach((c, idx) => {
      const cx = pad + idx * (cardW + gap);
      roundRect(ctx, cx, y, cardW, cardH, 18);
      ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = "#8d95a5";
      ctx.font = `600 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(c.label, cx + 22, y + 34);
      ctx.fillStyle = c.color;
      ctx.font = `700 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(c.value, cx + 22, y + 74);
    });
    y += cardH + 20;
  }

  // Chart card.
  const chartX = pad;
  const chartY = y + (wide ? 22 : 24);
  const chartW = innerW;
  const chartH = wide ? 268 : 660;

  roundRect(ctx, chartX, chartY, chartW, chartH, wide ? 18 : 24);
  ctx.fillStyle = "rgba(255, 255, 255, 0.025)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 1;
  ctx.stroke();

  const portDollars = data.path.values.map((v) => v * scale);
  const sigDollars = showSignal && data.signalFollow ? data.signalFollow.values.map((v) => v * scale) : null;
  const spyDollars = showSpy && data.spyValues ? data.spyValues.map((v) => v * scale) : null;

  const allSeries = [
    ...portDollars,
    ...(sigDollars ?? []),
    ...(spyDollars ?? []),
    data.capital,
  ];
  const min0 = Math.min(...allSeries);
  const max0 = Math.max(...allSeries);
  const span0 = max0 - min0 || 1;
  const minV = min0 - span0 * 0.08;
  const maxV = max0 + span0 * 0.08;
  const spanV = maxV - minV;

  const plotL = chartX + (wide ? 24 : 32);
  const plotR = chartX + chartW - (wide ? 24 : 32);
  const plotT = chartY + (wide ? 42 : 58);
  const plotB = chartY + chartH - (wide ? 28 : 44);
  const plotW = plotR - plotL;
  const plotH = plotB - plotT;

  const xAt = (i: number) => plotL + (plotW * i) / Math.max(1, portDollars.length - 1);
  const yAt = (v: number) => plotT + plotH * (1 - (v - minV) / spanV);

  // Gridlines.
  ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
  ctx.lineWidth = 1;
  for (let g = 0; g <= 3; g++) {
    const gy = plotT + (plotH * g) / 3;
    ctx.beginPath();
    ctx.moveTo(plotL, gy);
    ctx.lineTo(plotR, gy);
    ctx.stroke();
  }

  // Starting capital baseline.
  const baseY = yAt(data.capital);
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.beginPath();
  ctx.moveTo(plotL, baseY);
  ctx.lineTo(plotR, baseY);
  ctx.stroke();
  ctx.restore();

  // SPY line.
  if (spyDollars) {
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = "rgba(156, 163, 175, 0.65)";
    ctx.lineWidth = wide ? 2 : 3;
    ctx.beginPath();
    spyDollars.forEach((v, i) => {
      const px = xAt(i);
      const py = yAt(v);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Portfolio line (+ subtle fill when not overridden by signal line).
  const drawCurve = (vals: number[], stroke: string, width: number, fillTop?: string) => {
    if (fillTop) {
      const grad = ctx.createLinearGradient(0, plotT, 0, plotB);
      grad.addColorStop(0, fillTop);
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.beginPath();
      vals.forEach((v, i) => {
        const px = xAt(i);
        const py = yAt(v);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.lineTo(xAt(vals.length - 1), plotB);
      ctx.lineTo(xAt(0), plotB);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    vals.forEach((v, i) => {
      const px = xAt(i);
      const py = yAt(v);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    const lx = xAt(vals.length - 1);
    const ly = yAt(vals.at(-1)!);
    ctx.beginPath();
    ctx.arc(lx, ly, wide ? 4.5 : 7, 0, Math.PI * 2);
    ctx.fillStyle = stroke;
    ctx.fill();
  };

  if (sigDollars) {
    drawCurve(portDollars, "rgba(229, 231, 235, 0.65)", wide ? 2.2 : 3.2);
    drawCurve(sigDollars, "#4ade80", wide ? 3 : 4.5, "rgba(74, 222, 128, 0.16)");
  } else {
    drawCurve(portDollars, "#f4f5f7", wide ? 2.8 : 4.2, "rgba(244, 245, 247, 0.12)");
  }

  // Chart top-left legend.
  let lx = plotL;
  const ly = chartY + (wide ? 22 : 32);
  const drawLegend = (label: string, color: string, dashed = false) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = wide ? 2.5 : 3.5;
    if (dashed) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + (wide ? 18 : 26), ly);
    ctx.stroke();
    ctx.restore();
    lx += wide ? 24 : 34;
    ctx.fillStyle = "#c8cdd8";
    ctx.font = `600 ${wide ? 13 : 19}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText(label, lx, ly + 0.5);
    lx += ctx.measureText(label).width + (wide ? 20 : 28);
  };

  if (sigDollars) {
    drawLegend(`Follow Signals ($${fmt(sigEnd ?? 0, 0)})`, "#4ade80");
    drawLegend(`Buy & Hold ($${fmt(endPortfolio, 0)})`, "rgba(229, 231, 235, 0.7)");
  } else {
    drawLegend(`Portfolio ($${fmt(endPortfolio, 0)})`, "#f4f5f7");
  }
  if (spyDollars && spyEnd != null) {
    drawLegend(`SPY ($${fmt(spyEnd, 0)})`, "#9ca3af", true);
  }

  // Holdings pills section.
  let hy = chartY + chartH + (wide ? 26 : 52);
  const activeHoldings = data.holdings.filter((h) => h.amount > 0);
  if (!wide) {
    ctx.fillStyle = "#8d95a5";
    ctx.font = `600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText("HOLDINGS", pad, hy);
    hy += 28;
  }

  const maxPills = wide ? 5 : 8;
  let px = pad;
  const pillHeight = wide ? 34 : 54;
  const pillGap = wide ? 10 : 14;
  const shown = activeHoldings.slice(0, maxPills);

  for (const h of shown) {
    const wt = data.capital > 0 ? Math.round((h.amount / data.capital) * 100) : 0;
    const timing = h.entryDate || h.exitDate
      ? ` · ${h.entryDate ? shortDate(h.entryDate) : "Start"} → ${h.exitDate ? shortDate(h.exitDate) : "End"}`
      : "";
    const label = `${h.ticker} ${wt}%${timing}`;
    ctx.font = `600 ${wide ? 13 : 20}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const pw = ctx.measureText(label).width + (wide ? 24 : 36);

    if (px + pw > W - pad) {
      if (wide) break;
      px = pad;
      hy += pillHeight + pillGap;
    }

    roundRect(ctx, px, hy, pw, pillHeight, 999);
    ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#e5e7eb";
    ctx.fillText(label, px + (wide ? 12 : 18), hy + pillHeight / 2 + 0.5);
    px += pw + pillGap;
  }

  if (activeHoldings.length > shown.length && !wide) {
    const more = `+${activeHoldings.length - shown.length} more`;
    ctx.fillStyle = "#9ca3af";
    ctx.font = `600 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText(more, px + 6, hy + pillHeight / 2 + 0.5);
  }

  if (!wide && showSignal && data.signalFollow) {
    const ruleY = hy + pillHeight + 56;
    roundRect(ctx, pad, ruleY, innerW, 110, 18);
    ctx.fillStyle = "rgba(74, 222, 128, 0.07)";
    ctx.fill();
    ctx.strokeStyle = "rgba(74, 222, 128, 0.24)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#6ee7b7";
    ctx.font = `600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText(
      `AUTO-FOLLOW SIGNALS · ${data.signalFollow.buys} BUYS · ${data.signalFollow.sells} SELLS`,
      pad + 26,
      ruleY + 38,
    );
    const buyText = data.signalRule?.buyOn.length ? data.signalRule.buyOn.join(" / ") : "None";
    const sellText = data.signalRule?.sellOn.length ? data.signalRule.sellOn.join(" / ") : "None";
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `500 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText(`Buys on ${buyText} · Exits to cash on ${sellText}`, pad + 26, ruleY + 76);
  }

  // Footer watermark.
  const footY = H - (wide ? 42 : 68);
  ctx.fillStyle = "#6b7280";
  ctx.font = `500 ${wide ? 13 : 19}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText("Simulated from historical EOD closes · Cash earns 0% · Not financial advice", pad, footY);

  ctx.textAlign = "right";
  ctx.fillStyle = "#d1d5db";
  ctx.font = `600 ${wide ? 14 : 21}px "Outfit", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText("intrisal.com", W - pad, footY);
  ctx.textAlign = "left";
}

function buildTextSummary(data: SimReceiptData) {
  const scale = (data.capital > 0 ? data.capital : 100) / 100;
  const endPortfolio = data.path.endValue * scale;
  const retPct = data.capital > 0 ? ((endPortfolio - data.capital) / data.capital) * 100 : 0;
  const active = data.holdings.filter((h) => h.amount > 0);
  const holdingsStr = active
    .map((h) => {
      const wt = data.capital > 0 ? Math.round((h.amount / data.capital) * 100) : 0;
      const dates = h.entryDate || h.exitDate
        ? ` (${h.entryDate ?? "start"} → ${h.exitDate ?? "end"})`
        : "";
      return `${h.ticker} ${wt}%${dates}`;
    })
    .join(", ");

  const lines = [
    `Intrisal ${data.range} Simulation Receipt`,
    `Holdings: ${holdingsStr}`,
    `Buy & Hold: $${fmt(data.capital, 0)} → $${fmt(endPortfolio, 2)} (${retPct >= 0 ? "+" : ""}${fmt(retPct, 1)}% · ${fmt(data.path.cagr * 100, 2)}% CAGR)`,
  ];

  if (data.followSignals && data.signalFollow) {
    const sigEnd = data.signalFollow.endValue * scale;
    const sigRet = data.capital > 0 ? ((sigEnd - data.capital) / data.capital) * 100 : 0;
    lines.push(
      `Follow Signals: $${fmt(data.capital, 0)} → $${fmt(sigEnd, 2)} (${sigRet >= 0 ? "+" : ""}${fmt(sigRet, 1)}% · ${data.signalFollow.buys} buys, ${data.signalFollow.sells} sells)`,
    );
    lines.push(`Trading sessions: ${data.path.dates[0]} to ${data.path.dates.at(-1)}`);
    for (const trade of data.signalFollow.trades) {
      const reason = trade.reason ?? trade.signal ?? "Scheduled exit";
      const close = trade.close.toLocaleString("en-US", { maximumFractionDigits: 8, minimumFractionDigits: 2 });
      lines.push(`${trade.date} · ${trade.ticker} · ${trade.side === "buy" ? "Bought" : "Sold"} at ${close} · ${reason}`);
    }
  }
  if (data.showSpy && data.spyStats) {
    const spyEnd = data.spyStats.endValue * scale;
    lines.push(`SPY Benchmark: $${fmt(spyEnd, 2)}`);
  }
  lines.push("intrisal.com");
  return lines.join("\n");
}

export function SimShareReceiptModal({
  open,
  data,
  onClose,
}: {
  open: boolean;
  data: SimReceiptData | null;
  onClose: () => void;
}) {
  const [aspect, setAspect] = useState<AspectMode>("wide");
  const [status, setStatus] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!open || !data || !canvasRef.current) return;
    drawReceiptCanvas(canvasRef.current, data, aspect);
  }, [open, data, aspect]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!status) return;
    const t = window.setTimeout(() => setStatus(null), 2200);
    return () => window.clearTimeout(t);
  }, [status]);

  if (!open || !data || typeof document === "undefined") return null;

  function downloadPng() {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;
    const link = document.createElement("a");
    link.download = `intrisal-receipt-${data.range.toLowerCase()}-${aspect}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    setStatus("Downloaded PNG");
  }

  async function copyImage() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("No image");
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        setStatus("Image copied to clipboard");
        return;
      }
      downloadPng();
    } catch {
      downloadPng();
    }
  }

  async function copySummary() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(buildTextSummary(data));
      setStatus("Summary copied");
    } catch {
      setStatus("Could not copy text");
    }
  }

  return createPortal(
    <div
      className="sim-receipt-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Share simulation receipt"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sim-receipt-modal">
        <header className="sim-receipt-head">
          <div>
            <h3>Share Receipt</h3>
            <p>Download or copy a crisp proof card for X, TikTok, or group chats.</p>
          </div>
          <button type="button" className="sim-receipt-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="sim-receipt-controls">
          <div className="sim-receipt-aspect" role="group" aria-label="Card format">
            <button
              type="button"
              aria-pressed={aspect === "wide"}
              onClick={() => setAspect("wide")}
            >
              16:9 Wide
            </button>
            <button
              type="button"
              aria-pressed={aspect === "tall"}
              onClick={() => setAspect("tall")}
            >
              9:16 Story
            </button>
          </div>
          {status ? <span className="sim-receipt-status" role="status">{status}</span> : null}
        </div>

        <div className={"sim-receipt-preview is-" + aspect}>
          <canvas ref={canvasRef} />
        </div>

        <footer className="sim-receipt-actions">
          <button type="button" className="sim-receipt-btn is-primary" onClick={downloadPng}>
            Download PNG
          </button>
          <button type="button" className="sim-receipt-btn" onClick={() => void copyImage()}>
            Copy image
          </button>
          <button type="button" className="sim-receipt-btn" onClick={() => void copySummary()}>
            Copy text
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
