"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type AspectMode = "wide" | "tall";

export type HoldingsShareSlice = {
  ticker: string;
  name?: string;
  percent: number;
  color: string;
};

export type HoldingsShareData = {
  holdingCount: number;
  totalValue: number;
  currency: "USD" | "CAD";
  slices: HoldingsShareSlice[];
};

const DATE_FMT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatMoney(value: number, currency: "USD" | "CAD") {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: value >= 1000 ? 0 : 2,
  });
}

function formatPct(value: number) {
  return value.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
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

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + "…").width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out.trimEnd() + "…";
}

function hexToRgba(hex: string, alpha: number) {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(118, 213, 182, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawGlassCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  roundRect(ctx, x, y, w, h, r);
  const fill = ctx.createLinearGradient(x, y, x, y + h);
  fill.addColorStop(0, "rgba(255, 255, 255, 0.045)");
  fill.addColorStop(1, "rgba(255, 255, 255, 0.018)");
  ctx.fillStyle = fill;
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Subtle top-edge highlight.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + r, y + 0.75);
  ctx.lineTo(x + w - r, y + 0.75);
  const topHighlight = ctx.createLinearGradient(x, y, x + w, y);
  topHighlight.addColorStop(0, "rgba(255,255,255,0)");
  topHighlight.addColorStop(0.5, "rgba(255,255,255,0.16)");
  topHighlight.addColorStop(1, "rgba(255,255,255,0)");
  ctx.strokeStyle = topHighlight;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawDonutChart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  slices: HoldingsShareSlice[],
  holdingCount: number,
  wide: boolean,
) {
  let startAngle = -Math.PI / 2;
  const totalPct = slices.reduce((sum, s) => sum + s.percent, 0) || 100;

  // Soft ambient glow behind the donut tinted by the largest holding.
  const leadColor = slices[0]?.color ?? "#76d5b6";
  const halo = ctx.createRadialGradient(cx, cy, innerR * 0.6, cx, cy, outerR * 1.32);
  halo.addColorStop(0, hexToRgba(leadColor, 0.16));
  halo.addColorStop(0.65, hexToRgba(leadColor, 0.05));
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR * 1.32, 0, Math.PI * 2);
  ctx.fill();

  // Subtle outer track ring.
  ctx.beginPath();
  ctx.arc(cx, cy, outerR + (wide ? 9 : 13), 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.055)";
  ctx.lineWidth = wide ? 1.2 : 1.6;
  ctx.stroke();

  const labelSpots: { angle: number; ticker: string; pct: number }[] = [];

  slices.forEach((slice, index) => {
    const sweep = index === slices.length - 1
      ? (-Math.PI / 2 + Math.PI * 2) - startAngle
      : (slice.percent / totalPct) * Math.PI * 2;
    const endAngle = startAngle + sweep;
    const midAngle = startAngle + sweep / 2;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, outerR, startAngle, endAngle);
    ctx.closePath();
    ctx.fillStyle = slice.color;
    ctx.fill();

    if (slices.length > 1) {
      ctx.strokeStyle = "#0b0d12";
      ctx.lineWidth = wide ? 3 : 4.5;
      ctx.stroke();
    }

    if (slice.percent >= 10) {
      labelSpots.push({ angle: midAngle, ticker: slice.ticker, pct: slice.percent });
    }

    startAngle = endAngle;
  });

  // Subtle glossy vignette across the donut ring for depth.
  const sheen = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0.14)");
  sheen.addColorStop(0.45, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(1, "rgba(0, 0, 0, 0.18)");
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
  ctx.fillStyle = sheen;
  ctx.fill("evenodd");
  ctx.restore();

  // Slice ticker + percentage pills inside large slices (>= 10%).
  const labelR = (outerR + innerR) / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const spot of labelSpots) {
    const lx = cx + Math.cos(spot.angle) * labelR;
    const ly = cy + Math.sin(spot.angle) * labelR;
    const tickerLabel = spot.ticker.length <= 6 ? spot.ticker : "";
    const pctLabel = `${Math.round(spot.pct)}%`;
    const label = tickerLabel ? `${tickerLabel} ${pctLabel}` : pctLabel;
    ctx.font = `700 ${wide ? 11.5 : 17}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const tw = ctx.measureText(label).width;
    const pw = tw + (wide ? 14 : 20);
    const ph = wide ? 22 : 32;
    roundRect(ctx, lx - pw / 2, ly - ph / 2, pw, ph, 999);
    ctx.fillStyle = "rgba(9, 11, 16, 0.78)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#f9fafb";
    ctx.fillText(label, lx, ly + 0.5);
  }

  // Inner cutout for donut style.
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  const innerBg = ctx.createRadialGradient(cx, cy - innerR * 0.25, 4, cx, cy, innerR);
  innerBg.addColorStop(0, "#141824");
  innerBg.addColorStop(1, "#0b0d13");
  ctx.fillStyle = innerBg;
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
  ctx.lineWidth = wide ? 1.5 : 2;
  ctx.stroke();

  // Center count.
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 ${Math.round(innerR * 0.64)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText(String(holdingCount), cx, cy - innerR * 0.13);

  ctx.fillStyle = "#949ba8";
  ctx.font = `600 ${Math.round(innerR * 0.2)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText(holdingCount === 1 ? "HOLDING" : "HOLDINGS", cx, cy + innerR * 0.34);
  ctx.textAlign = "left";
}

function drawHoldingsCanvas(
  canvas: HTMLCanvasElement,
  data: HoldingsShareData,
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

  const slices = data.slices;
  const lead = slices[0];
  const second = slices[1];
  const top3Pct = slices.slice(0, 3).reduce((sum, s) => sum + s.percent, 0);

  // Background — deep Intrisal obsidian with dual ambient color glows.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0a0c12");
  bg.addColorStop(0.5, "#0e121b");
  bg.addColorStop(1, "#080a0f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow1 = ctx.createRadialGradient(W * 0.18, H * 0.14, 10, W * 0.18, H * 0.14, W * 0.72);
  glow1.addColorStop(0, hexToRgba(lead?.color ?? "#76d5b6", 0.13));
  glow1.addColorStop(0.55, hexToRgba(lead?.color ?? "#76d5b6", 0.03));
  glow1.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  if (second) {
    const glow2 = ctx.createRadialGradient(W * 0.86, H * 0.84, 10, W * 0.86, H * 0.84, W * 0.65);
    glow2.addColorStop(0, hexToRgba(second.color, 0.1));
    glow2.addColorStop(0.6, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, W, H);
  }

  const pad = wide ? 52 : 68;
  const innerW = W - pad * 2;

  // Outer hairline frame.
  roundRect(ctx, 20, 20, W - 40, H - 40, wide ? 24 : 36);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Header row: Intrisal wordmark + pill badge + date.
  const headerY = pad;
  ctx.fillStyle = "#f8fafc";
  ctx.font = `600 ${wide ? 30 : 44}px "Outfit", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Intrisal", pad, headerY + (wide ? 14 : 22));

  const pillText = "PORTFOLIO ALLOCATION";
  ctx.font = `600 ${wide ? 11.5 : 16}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const pillW = ctx.measureText(pillText).width + (wide ? 24 : 36);
  const pillH = wide ? 26 : 38;
  const pillX = pad + (wide ? 118 : 176);
  const pillY = headerY + (wide ? 1 : 3);
  roundRect(ctx, pillX, pillY, pillW, pillH, 999);
  ctx.fillStyle = "rgba(118, 213, 182, 0.12)";
  ctx.fill();
  ctx.strokeStyle = "rgba(118, 213, 182, 0.32)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#76d5b6";
  ctx.fillText(pillText, pillX + (wide ? 12 : 18), pillY + pillH / 2 + 0.5);

  ctx.textAlign = "right";
  ctx.fillStyle = "#949ba8";
  ctx.font = `500 ${wide ? 15 : 22}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText(DATE_FMT.format(new Date()), W - pad, headerY + (wide ? 14 : 22));
  ctx.textAlign = "left";

  if (wide) {
    // 16:9 Wide layout
    const bodyTop = pad + 54;
    const bodyBottom = H - 68;
    const bodyH = bodyBottom - bodyTop;

    const leftW = 446;
    drawGlassCard(ctx, pad, bodyTop, leftW, bodyH, 22);

    // Donut centered nicely in upper portion of left card, with quick summary strip below.
    const donutCy = bodyTop + bodyH * 0.44;
    drawDonutChart(ctx, pad + leftW / 2, donutCy, 162, 82, slices, data.holdingCount, true);

    // Bottom metric strip inside the chart card.
    const stripY = bodyTop + bodyH - 76;
    const stripPad = 20;
    const stripGap = 10;
    const chipW = (leftW - stripPad * 2 - stripGap) / 2;
    const chipH = 56;
    const chips = [
      {
        label: `TOTAL VALUE · ${data.currency}`,
        value: formatMoney(data.totalValue, data.currency),
        accent: "#ffffff",
      },
      {
        label: "LARGEST POSITION",
        value: lead ? `${lead.ticker} · ${formatPct(lead.percent)}` : "—",
        accent: lead?.color ?? "#f4f5f7",
      },
    ];
    chips.forEach((chip, i) => {
      const cx = pad + stripPad + i * (chipW + stripGap);
      roundRect(ctx, cx, stripY, chipW, chipH, 13);
      ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#8d95a5";
      ctx.font = `600 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(chip.label, cx + 14, stripY + 18);

      ctx.fillStyle = chip.accent;
      ctx.font = `700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(truncateText(ctx, chip.value, chipW - 28), cx + 14, stripY + 40);
    });

    // Right card: Ranked holdings breakdown that fills its height cleanly.
    const listX = pad + leftW + 22;
    const listW = W - pad - listX;
    drawGlassCard(ctx, listX, bodyTop, listW, bodyH, 22);

    ctx.fillStyle = "#8d95a5";
    ctx.font = `600 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText("HOLDINGS BREAKDOWN", listX + 26, bodyTop + 28);

    const rowsTop = bodyTop + 48;
    const rowsPadBottom = 20;
    const availH = bodyH - (rowsTop - bodyTop) - rowsPadBottom;
    const count = Math.max(1, slices.length);
    const maxPct = Math.max(...slices.map((s) => s.percent), 1);

    // Spacious card rows for <= 6 holdings; sleek compact rows for 7+.
    const spacious = count <= 6;
    const gap = spacious ? 10 : 5;
    const rowH = Math.min(spacious ? 78 : 44, (availH - gap * (count - 1)) / count);
    const totalRowsH = rowH * count + gap * (count - 1);
    const startY = rowsTop + Math.max(0, (availH - totalRowsH) / 2);

    slices.forEach((slice, idx) => {
      const y0 = startY + idx * (rowH + gap);
      const ry = y0 + rowH / 2;

      if (spacious) {
        roundRect(ctx, listX + 20, y0, listW - 40, rowH, 14);
        ctx.fillStyle = "rgba(255, 255, 255, 0.032)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.075)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Vertical color accent bar on the left edge of the row card.
        roundRect(ctx, listX + 28, y0 + 12, 5, rowH - 24, 999);
        ctx.fillStyle = slice.color;
        ctx.fill();

        // Ticker + company name stacked cleanly.
        const textX = listX + 46;
        const barLeft = listX + listW - 228;
        const maxTextW = barLeft - textX - 18;
        if (slice.name) {
          ctx.fillStyle = "#f8fafc";
          ctx.font = `700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
          ctx.fillText(slice.ticker, textX, ry - 10);

          ctx.fillStyle = "#8d95a5";
          ctx.font = `500 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
          ctx.fillText(truncateText(ctx, slice.name, maxTextW), textX, ry + 11);
        } else {
          ctx.fillStyle = "#f8fafc";
          ctx.font = `700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
          ctx.fillText(slice.ticker, textX, ry + 0.5);
        }

        // Progress bar.
        const barW = 116;
        const barH = 8;
        const barX = barLeft;
        const barY = ry - barH / 2;
        roundRect(ctx, barX, barY, barW, barH, 999);
        ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
        ctx.fill();

        const fillW = Math.max(8, (slice.percent / maxPct) * barW);
        roundRect(ctx, barX, barY, fillW, barH, 999);
        ctx.fillStyle = slice.color;
        ctx.fill();

        // Percentage.
        ctx.textAlign = "right";
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.fillText(formatPct(slice.percent), listX + listW - 34, ry + 0.5);
        ctx.textAlign = "left";
      } else {
        // Compact sleek row for 7–11 slices.
        if (idx % 2 === 0) {
          roundRect(ctx, listX + 18, y0, listW - 36, rowH, 10);
          ctx.fillStyle = "rgba(255, 255, 255, 0.022)";
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(listX + 34, ry, 5, 0, Math.PI * 2);
        ctx.fillStyle = slice.color;
        ctx.fill();

        ctx.fillStyle = "#f4f5f7";
        ctx.font = `700 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.fillText(slice.ticker, listX + 50, ry + 0.5);
        const tickerW = ctx.measureText(slice.ticker).width;

        if (slice.name) {
          const nameX = listX + 50 + tickerW + 10;
          const barLeft = listX + listW - 196;
          const maxNameW = barLeft - nameX - 14;
          if (maxNameW > 40) {
            ctx.fillStyle = "#8d95a5";
            ctx.font = `500 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.fillText(truncateText(ctx, slice.name, maxNameW), nameX, ry + 0.5);
          }
        }

        const barW = 100;
        const barH = 6.5;
        const barX = listX + listW - 196;
        const barY = ry - barH / 2;
        roundRect(ctx, barX, barY, barW, barH, 999);
        ctx.fillStyle = "rgba(255, 255, 255, 0.075)";
        ctx.fill();

        const fillW = Math.max(6, (slice.percent / maxPct) * barW);
        roundRect(ctx, barX, barY, fillW, barH, 999);
        ctx.fillStyle = slice.color;
        ctx.fill();

        ctx.textAlign = "right";
        ctx.fillStyle = "#f8fafc";
        ctx.font = `700 15.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.fillText(formatPct(slice.percent), listX + listW - 26, ry + 0.5);
        ctx.textAlign = "left";
      }
    });
  } else {
    // 9:16 Story layout — balanced, zero dead space.
    // Summary highlight strip below header.
    const statsY = pad + 78;
    const statsH = 114;
    const statGap = 16;
    const statW = (innerW - statGap * 2) / 3;
    const stats = [
      {
        label: `TOTAL VALUE`,
        value: formatMoney(data.totalValue, data.currency),
        sub: `${data.currency} · ${data.holdingCount} ${data.holdingCount === 1 ? "holding" : "holdings"}`,
        accent: "#ffffff",
      },
      {
        label: "TOP HOLDING",
        value: lead ? lead.ticker : "—",
        sub: lead ? formatPct(lead.percent) : "",
        accent: lead?.color ?? "#f4f5f7",
      },
      {
        label: slices.length >= 3 ? "TOP 3 WEIGHT" : "ALLOCATED",
        value: formatPct(top3Pct),
        sub: slices.length >= 3 ? "Concentration" : "Total weight",
        accent: "#f8fafc",
      },
    ];
    stats.forEach((stat, idx) => {
      const sx = pad + idx * (statW + statGap);
      drawGlassCard(ctx, sx, statsY, statW, statsH, 20);
      ctx.fillStyle = "#8d95a5";
      ctx.font = `600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(stat.label, sx + 22, statsY + 30);

      ctx.fillStyle = stat.accent;
      ctx.font = `700 32px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(truncateText(ctx, stat.value, statW - 44), sx + 22, statsY + 68);

      if (stat.sub) {
        ctx.fillStyle = "#949ba8";
        ctx.font = `500 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.fillText(stat.sub, sx + 22, statsY + 96);
      }
    });

    // Donut chart card — generous & prominent.
    const chartCardY = statsY + statsH + 24;
    const chartCardH = 660;
    drawGlassCard(ctx, pad, chartCardY, innerW, chartCardH, 30);
    drawDonutChart(ctx, W / 2, chartCardY + chartCardH / 2, 258, 128, slices, data.holdingCount, false);

    // Holdings breakdown card — fills remaining height dynamically.
    const listY = chartCardY + chartCardH + 24;
    const listH = H - 118 - listY;
    drawGlassCard(ctx, pad, listY, innerW, listH, 30);

    ctx.fillStyle = "#8d95a5";
    ctx.font = `600 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText("HOLDINGS BREAKDOWN", pad + 36, listY + 42);

    const rowsTop = listY + 74;
    const rowsPadBottom = 30;
    const availH = listH - (rowsTop - listY) - rowsPadBottom;
    const count = Math.max(1, slices.length);
    const maxPct = Math.max(...slices.map((s) => s.percent), 1);

    const spacious = count <= 6;
    const gap = spacious ? 18 : 10;
    const rowH = Math.min(spacious ? 148 : 74, (availH - gap * (count - 1)) / count);
    const totalRowsH = rowH * count + gap * (count - 1);
    const startY = rowsTop + Math.max(0, (availH - totalRowsH) / 2);

    slices.forEach((slice, idx) => {
      const y0 = startY + idx * (rowH + gap);
      const cardX = pad + 28;
      const cardW = innerW - 56;

      if (spacious) {
        roundRect(ctx, cardX, y0, cardW, rowH, 20);
        ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Left color pill accent.
        roundRect(ctx, cardX + 16, y0 + 18, 8, rowH - 36, 999);
        ctx.fillStyle = slice.color;
        ctx.fill();

        const topRowY = y0 + rowH * 0.36;
        const textX = cardX + 42;

        // Ticker + company name.
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 32px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.fillText(slice.ticker, textX, topRowY);
        const tickerW = ctx.measureText(slice.ticker).width;

        if (slice.name) {
          const nameX = textX + tickerW + 16;
          const maxNameW = cardX + cardW - 190 - nameX;
          if (maxNameW > 60) {
            ctx.fillStyle = "#949ba8";
            ctx.font = `500 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.fillText(truncateText(ctx, slice.name, maxNameW), nameX, topRowY + 2);
          }
        }

        // Bold right-aligned percentage.
        ctx.textAlign = "right";
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 34px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.fillText(formatPct(slice.percent), cardX + cardW - 28, topRowY);
        ctx.textAlign = "left";

        // Full-width visual weight bar along the bottom of the card.
        const barX = textX;
        const barW = cardX + cardW - 28 - barX;
        const barH = 12;
        const barY = y0 + rowH * 0.72 - barH / 2;
        roundRect(ctx, barX, barY, barW, barH, 999);
        ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
        ctx.fill();

        const fillW = Math.max(16, (slice.percent / maxPct) * barW);
        roundRect(ctx, barX, barY, fillW, barH, 999);
        ctx.fillStyle = slice.color;
        ctx.fill();
      } else {
        const ry = y0 + rowH / 2;
        roundRect(ctx, cardX, y0, cardW, rowH, 15);
        ctx.fillStyle = idx % 2 === 0 ? "rgba(255, 255, 255, 0.032)" : "rgba(255, 255, 255, 0.015)";
        ctx.fill();

        ctx.beginPath();
        ctx.arc(cardX + 24, ry, 8, 0, Math.PI * 2);
        ctx.fillStyle = slice.color;
        ctx.fill();

        ctx.fillStyle = "#f8fafc";
        ctx.font = `700 25px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.fillText(slice.ticker, cardX + 46, ry + 1);
        const tickerW = ctx.measureText(slice.ticker).width;

        if (slice.name) {
          const nameX = cardX + 46 + tickerW + 14;
          const barLeft = cardX + cardW - 295;
          const maxNameW = barLeft - nameX - 16;
          if (maxNameW > 50) {
            ctx.fillStyle = "#949ba8";
            ctx.font = `500 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.fillText(truncateText(ctx, slice.name, maxNameW), nameX, ry + 1);
          }
        }

        const barW = 152;
        const barH = 10;
        const barX = cardX + cardW - 295;
        const barY = ry - barH / 2;
        roundRect(ctx, barX, barY, barW, barH, 999);
        ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
        ctx.fill();

        const fillW = Math.max(10, (slice.percent / maxPct) * barW);
        roundRect(ctx, barX, barY, fillW, barH, 999);
        ctx.fillStyle = slice.color;
        ctx.fill();

        ctx.textAlign = "right";
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 25px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.fillText(formatPct(slice.percent), cardX + cardW - 22, ry + 1);
        ctx.textAlign = "left";
      }
    });
  }

  // Footer watermark.
  const footY = H - (wide ? 38 : 64);
  ctx.fillStyle = "#6b7280";
  ctx.font = `500 ${wide ? 13 : 19}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText("Portfolio allocation snapshot · Not financial advice", pad, footY);

  ctx.textAlign = "right";
  ctx.fillStyle = "#d1d5db";
  ctx.font = `600 ${wide ? 14 : 21}px "Outfit", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText("intrisal.com", W - pad, footY);
  ctx.textAlign = "left";
}

function buildTextSummary(data: HoldingsShareData) {
  const lines = [
    `Intrisal Portfolio Allocation · ${formatMoney(data.totalValue, data.currency)} ${data.currency} (${data.holdingCount} ${data.holdingCount === 1 ? "holding" : "holdings"})`,
    ...data.slices.map((s) => `${s.ticker}: ${formatPct(s.percent)}`),
    "intrisal.com",
  ];
  return lines.join("\n");
}

export function HoldingsShareModal({
  open,
  data,
  onClose,
}: {
  open: boolean;
  data: HoldingsShareData | null;
  onClose: () => void;
}) {
  const [aspect, setAspect] = useState<AspectMode>("wide");
  const [status, setStatus] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [closing, setClosing] = useState(false);
  const visible = open && data !== null;

  useEffect(() => {
    if (!visible) {
      setClosing(false);
      return;
    }
    const previousFocus = document.activeElement;
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [visible]);

  useEffect(() => {
    if (!open || !data || !canvasRef.current) return;
    drawHoldingsCanvas(canvasRef.current, data, aspect);
  }, [open, data, aspect]);

  useEffect(() => {
    if (!visible || !closing) return;
    const timeout = window.setTimeout(onClose, 240);
    return () => window.clearTimeout(timeout);
  }, [visible, closing, onClose]);

  useEffect(() => {
    if (!visible) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) onClose();
      else setClosing(true);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, onClose]);

  function dismiss() {
    if (closing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) onClose();
    else setClosing(true);
  }

  useEffect(() => {
    if (!status) return;
    const t = window.setTimeout(() => setStatus(null), 2200);
    return () => window.clearTimeout(t);
  }, [status]);

  if (!open || !data || typeof document === "undefined") return null;

  function downloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `intrisal-holdings-${aspect}.png`;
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
      className="sim-receipt-backdrop holdings-share-backdrop"
      data-closing={closing}
      role="dialog"
      aria-modal="true"
      aria-label="Share holdings allocation"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div className="sim-receipt-modal" inert={closing}>
        <header className="sim-receipt-head">
          <div>
            <h3>Share Holdings</h3>
            <p>Download or copy your portfolio pie chart and allocation percentages.</p>
          </div>
          <button type="button" className="sim-receipt-close" ref={closeButton} onClick={dismiss} aria-label="Close">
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
