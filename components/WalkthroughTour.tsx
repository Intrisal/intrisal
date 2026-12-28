"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SimState } from "@/lib/portfolioSim";
import type { StockView } from "@/components/Dashboard";

export type WalkthroughSection = "home" | "learn" | "simulation" | "watchlist" | "holdings" | "strong-buys";
export type WalkthroughScope = "quick" | "full" | "home" | "stock" | "learn" | "simulation" | "watchlist" | "holdings" | "strong-buys";

export type WalkthroughDriver = {
  goHome: () => void;
  goSection: (section: WalkthroughSection) => void;
  openMyStocks: (tab: "watchlist" | "holdings") => void;
  openStock: (ticker: string, view?: StockView) => void;
  selectAnalysis: (view: StockView) => void;
  setSearch: (query: string, openResults: boolean) => void;
  setWatchlist: (updater: string[] | ((prev: string[]) => string[])) => void;
  setSim: (updater: SimState | ((prev: SimState) => SimState)) => void;
};

type RectBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type TargetResolver = string | (() => (Element | null | undefined)[] | Element | null);

type CursorAction = {
  moveTo: (selector: string | (() => Element | null), offset?: { rx?: number; ry?: number }) => Promise<Element | null>;
  click: (selector: string | (() => Element | null), opts?: { triggerDomClick?: boolean }) => Promise<Element | null>;
  sweepHorizontally: (selector: string, fromRatio: number, toRatio: number, durationMs?: number) => Promise<void>;
  wait: (ms: number) => Promise<void>;
  waitFor: (selector: string | (() => Element | null), timeoutMs?: number) => Promise<Element | null>;
  frameNow: () => Promise<void>;
  isCancelled: () => boolean;
};

type WalkthroughStep = {
  id: string;
  chapter: string;
  scopes: WalkthroughScope[];
  title: string;
  body: string;
  targets: TargetResolver;
  padding?: number;
  cleanup?: () => void;
  run: (driver: WalkthroughDriver, cursor: CursorAction) => Promise<void>;
};

const DEMO_PEER_STOCKS = ["AAPL", "MSFT", "GOOG", "AMZN", "META", "TSLA", "COST"];

function mobileBottomChrome() {
  if (typeof window === "undefined" || window.innerWidth > 900) return 0;
  const nav = document.querySelector<HTMLElement>("#navDock")?.getBoundingClientRect();
  const strip = document.querySelector<HTMLElement>(".layout:not(.home) .watch-dock")?.getBoundingClientRect();
  const tops = [nav, strip].filter((rect): rect is DOMRect => Boolean(rect && rect.height > 0 && rect.top < window.innerHeight));
  if (!tops.length) return 0;
  return Math.ceil(window.innerHeight - Math.min(...tops.map((rect) => rect.top))) + 8;
}

function hudIsLifted(hudOnTop = false) {
  if (hudOnTop) return true;
  const hudRect = typeof document !== "undefined"
    ? document.querySelector<HTMLElement>(".walkthrough-hud")?.getBoundingClientRect()
    : null;
  return Boolean(hudRect && hudRect.height > 0 && hudRect.top < window.innerHeight * 0.42);
}

function getStageClearance(hudOnTop = false) {
  const isCompact = typeof window !== "undefined" && window.innerWidth <= 900;
  const topEl = typeof document !== "undefined" ? document.querySelector<HTMLElement>(".walkthrough-topbar") : null;
  const hudEl = typeof document !== "undefined" ? document.querySelector<HTMLElement>(".walkthrough-hud") : null;
  const topRect = topEl?.getBoundingClientRect();
  const hudRect = hudEl?.getBoundingClientRect();
  const chrome = mobileBottomChrome();
  const lifted = hudIsLifted(hudOnTop);

  if (lifted) {
    const top = hudRect && hudRect.bottom > 0
      ? Math.ceil(hudRect.bottom) + 10
      : isCompact ? 236 : 210;
    return { top, bottom: Math.max(16, chrome) };
  }

  const top = topRect && topRect.bottom > 0
    ? Math.ceil(topRect.bottom) + 10
    : isCompact ? 58 : 66;
  const hudBottom = hudRect && hudRect.height > 0 && hudRect.top > window.innerHeight * 0.42
    ? Math.ceil(window.innerHeight - hudRect.top) + 10
    : isCompact ? 248 : 168;
  return { top, bottom: Math.max(hudBottom, chrome) };
}

function holdingsImportButton() {
  return findButtonByText("article.holdings-panel", "Import holdings");
}

function closeHoldingsImport() {
  const dialog = document.querySelector<HTMLDialogElement>("dialog.hold-import-dialog[open]");
  dialog?.querySelector<HTMLButtonElement>("button")?.click();
}

function closeExpandedControl(selector: string) {
  const control = document.querySelector<HTMLElement>(selector);
  if (!control || control.dataset.tourClosing === "1") return;
  control.dataset.tourClosing = "1";
  control.click();
  window.setTimeout(() => {
    delete control.dataset.tourClosing;
  }, 0);
}

function closeHoldingsAddMenu() {
  closeExpandedControl(".hold-add-trigger[aria-expanded='true']");
}

function closeHoldingsColumns() {
  closeExpandedControl(".hold-columns-toggle[aria-expanded='true']");
}

function closeHoldingsMenus() {
  closeHoldingsImport();
  closeHoldingsAddMenu();
  closeHoldingsColumns();
}

function resolveElements(resolver: TargetResolver): Element[] {
  if (typeof resolver === "string") {
    return Array.from(document.querySelectorAll(resolver));
  }
  const out = resolver();
  if (!out) return [];
  if (Array.isArray(out)) return out.filter((el): el is Element => Boolean(el));
  return [out];
}

function querySingle(selector: string | (() => Element | null)): Element | null {
  if (typeof selector === "function") return selector();
  return document.querySelector(selector);
}

function findButtonByText(containerSelector: string, label: string): HTMLElement | null {
  const root = document.querySelector(containerSelector);
  if (!root) return null;
  const normalized = label.trim().toLowerCase();
  for (const btn of root.querySelectorAll<HTMLElement>("button")) {
    if ((btn.textContent ?? "").trim().toLowerCase() === normalized) return btn;
  }
  return null;
}

function closeOpenRevenueDialog() {
  const openDialog = document.querySelector<HTMLDialogElement>("dialog.fundamental-dialog[open]");
  if (openDialog) {
    try {
      openDialog.close();
    } catch {}
  }
}

function closeHistoryPopovers() {
  for (const btn of document.querySelectorAll<HTMLButtonElement>(".signal-history-toggle[aria-expanded='true']")) {
    btn.click();
  }
}

function closeCompanyDescription() {
  const closeBtn = document.querySelector<HTMLButtonElement>(".company-description-popover-close");
  if (closeBtn) {
    closeBtn.click();
    return;
  }
  const toggle = document.querySelector<HTMLButtonElement>(".company-description-toggle[aria-expanded='true']");
  if (toggle) toggle.click();
}

function closeSignalHistoryFilters() {
  const toggle = document.querySelector<HTMLButtonElement>(".signal-history-filter-button[aria-expanded='true']");
  if (toggle) toggle.click();
}

function closeWatchlistDigest() {
  const back = document.querySelector<HTMLButtonElement>(".watchlist-digest-back");
  if (back) back.click();
}

function clearChartScrub() {
  const svg = document.querySelector("svg.stock-chart");
  if (svg) {
    svg.dispatchEvent(new PointerEvent("pointerleave", { bubbles: true }));
    svg.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
  }
}

function setNavLabelsForced(forced: boolean) {
  document.documentElement.toggleAttribute("data-walkthrough-show-nav", forced);
}

function tourScrollTop() {
  return Math.max(window.scrollY, document.documentElement.scrollTop, document.body.scrollTop);
}

function scrollTourTo(top: number) {
  const next = Math.max(0, top);
  window.scrollTo({ top: next, behavior: "smooth" });
  document.documentElement.scrollTo({ top: next, behavior: "smooth" });
  document.body.scrollTo({ top: next, behavior: "smooth" });
}

function closeExpanded(selector: string) {
  document.querySelector<HTMLButtonElement>(selector + '[aria-expanded="true"]')?.click();
}

const advancedPickerToggle = ".advanced-kpi-title .advanced-metric-toggle";
const advancedPicker = '.advanced-kpi-picker[data-open="true"]';

// Keep this tour to the essentials. When a feature or layout changes, update its full step and check the quick tour's copy and spotlights.
function buildQuickSteps(showLearn: boolean): WalkthroughStep[] {
  const stops: (Omit<WalkthroughStep, "scopes" | "targets" | "run"> & {
    targets: string;
    show: (driver: WalkthroughDriver) => void;
  })[] = [
    {
      id: "quick-search",
      chapter: "Home",
      title: "Find a stock or ETF",
      body: "Search by name or ticker to open its chart and research. Add it to your watchlist from the stock page.",
      targets: ".search-bar",
      show: (driver) => driver.goHome(),
    },
    {
      id: "quick-signal",
      chapter: "Graph Analysis",
      title: "Read the signal and its history",
      body: "Check the current signal, price trend, and key stats. Open signal history to see when the rating changed. Use Alert to follow future changes.",
      targets: ".stock-signal-row",
      show: (driver) => driver.openStock("NVDA", "graph"),
    },
    {
      id: "quick-research",
      chapter: "Stock Research",
      title: "Research and compare",
      body: "Open Valuation, Fundamental, or Advanced for deeper research. From Graph Analysis, use Compare to view two stocks or two ETFs side by side.",
      targets: ".stock-analysis-switch, .compare-launch",
      show: (driver) => driver.openStock("NVDA", "graph"),
    },
    {
      id: "quick-my-stocks",
      chapter: "Watchlist and Holdings",
      title: "Track your watchlist and holdings",
      body: "Holdings shows value, gain, weight, and target. Import a screenshot or CSV, then review every row before it is saved. Watchlist keeps the stocks you follow, and Home has the weekly signal digest.",
      targets: ".hold-overview",
      show: (driver) => {
        driver.setWatchlist((prev) => prev.length ? prev : ["NVDA", "MSFT"]);
        driver.openMyStocks("holdings");
      },
    },
    {
      id: "quick-simulation",
      chapter: "Simulation",
      title: "See how a portfolio would have performed",
      body: "Set starting capital, tickers, and weights, then choose a date range. You can benchmark against SPY and compare following Intrisal signals with the portfolio left unchanged.",
      targets: "#simCapital",
      show: (driver) => driver.goSection("simulation"),
    },
    {
      id: "quick-navigation",
      chapter: "Navigation",
      title: "Find ideas and get help",
      body: showLearn ? "Use Research to filter the market and Learn to explore investing concepts. Use Help in the top right to replay a page tour." : "Use Research to filter the market. Use Help in the top right to replay a page tour.",
      targets: "#navDock",
      cleanup: () => setNavLabelsForced(false),
      show: (driver) => {
        driver.goHome();
        setNavLabelsForced(true);
      },
    },
  ];

  return stops.map(({ show, ...step }) => ({
    ...step,
    scopes: ["quick"],
    run: async (driver, cursor) => {
      show(driver);
      await cursor.waitFor(step.targets);
    },
  }));
}

function buildSteps(showLearn: boolean): WalkthroughStep[] {
  return [
    {
      id: "home-search",
      chapter: "Home",
      scopes: ["full", "home"],
      title: "Search for any stock",
      body: "Type a company name or ticker symbol here to look up its price, financial health, and rating.",
      targets: ".search-bar",
      padding: 12,
      run: async (driver, cursor) => {
        closeOpenRevenueDialog();
        closeHistoryPopovers();
        closeCompanyDescription();
        closeSignalHistoryFilters();
        closeWatchlistDigest();
        setNavLabelsForced(false);
        driver.setSearch("", false);
        driver.setWatchlist([]);
        driver.goHome();
        await cursor.waitFor(".search-bar");
        await cursor.frameNow();
        await cursor.moveTo(".search-bar", { rx: 0.42, ry: 0.5 });
      },
    },
    {
      id: "home-watchlist-recents",
      chapter: "Home",
      scopes: ["full", "home"],
      title: "Your 8 most recently visited stocks",
      body: "Start your watchlist right below search. Once you add stocks, your 8 most recently visited companies stay here for one-click access.",
      targets: () => [
        document.querySelector(".watch-strip") ?? document.querySelector(".watch-create") ?? document.querySelector(".watch-dock"),
      ],
      padding: 14,
      run: async (driver, cursor) => {
        closeWatchlistDigest();
        driver.setSearch("", false);
        driver.goHome();
        driver.setWatchlist([]);
        const createBtn = await cursor.waitFor(".watch-create", 1000);
        if (createBtn) {
          await cursor.frameNow();
          await cursor.moveTo(".watch-create");
          await cursor.wait(750);
        }
        if (cursor.isCancelled()) return;
        driver.setWatchlist([...DEMO_PEER_STOCKS, "AVGO"]);
        await cursor.waitFor("#watchRow .watch-chip", 1000);
        await cursor.frameNow();
        await cursor.moveTo("#watchRow", { rx: 0.5, ry: 0.48 });
      },
    },
    {
      id: "home-weekly-digest",
      chapter: "Home",
      scopes: ["full", "home"],
      title: "Weekly digest",
      body: "See which watchlist signals changed this week and why. The optional email includes the same reasons.",
      targets: () => [
        document.querySelector(".watchlist-digest-panel") ??
          document.querySelector(".watchlist-digest-launch"),
      ],
      padding: 14,
      run: async (driver, cursor) => {
        closeWatchlistDigest();
        driver.setSearch("", false);
        driver.goHome();
        driver.setWatchlist([...DEMO_PEER_STOCKS, "AVGO"]);
        const launch = await cursor.waitFor(".watchlist-digest-launch", 1800);
        if (!launch || cursor.isCancelled()) return;
        await cursor.frameNow();
        await cursor.wait(350);
        await cursor.click(".watchlist-digest-launch");
        await cursor.waitFor(".watchlist-digest-panel", 1200);
        await cursor.frameNow();
        await cursor.moveTo(".watchlist-digest-panel", { rx: 0.5, ry: 0.42 });
      },
    },
    {
      id: "home-invest",
      chapter: "Home",
      scopes: ["full", "home"],
      title: "Invest and add the buys to Holdings",
      body: "Use Invest to enter a deposit, choose stocks, and save the buys. The cash and shares go straight into Holdings.",
      targets: ".home-invest-start",
      padding: 12,
      run: async (driver, cursor) => {
        closeWatchlistDigest();
        driver.setSearch("", false);
        driver.goHome();
        driver.setWatchlist([...DEMO_PEER_STOCKS, "AVGO"]);
        await cursor.waitFor(".home-invest-start", 1800);
        await cursor.frameNow();
        await cursor.moveTo(".home-invest-start");
      },
    },
    {
      id: "home-search-demo",
      chapter: "Home",
      scopes: ["full", "home"],
      title: "Open a company from search",
      body: "As you type, matching stocks appear instantly below. Click any result to open its full analysis page.",
      targets: () => [
        document.querySelector(".search-bar"),
        document.querySelector(".search-wrap .results.open"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        closeWatchlistDigest();
        driver.goHome();
        driver.setWatchlist([...DEMO_PEER_STOCKS]);
        driver.setSearch("", false);
        await cursor.waitFor("#searchInput", 1000);
        await cursor.frameNow();
        await cursor.click("#searchInput", { triggerDomClick: false });
        await cursor.wait(220);

        const word = "NVIDIA";
        for (let i = 1; i <= word.length; i++) {
          if (cursor.isCancelled()) return;
          driver.setSearch(word.slice(0, i), true);
          await cursor.wait(155);
        }
        await cursor.frameNow();
        await cursor.wait(650);

        const nvdaResult = () => {
          for (const row of document.querySelectorAll<HTMLElement>("#results .result-main")) {
            if (row.querySelector(".tk")?.textContent?.trim() === "NVDA") return row;
          }
          return document.querySelector("#results .result-main");
        };
        await cursor.moveTo(nvdaResult, { rx: 0.38, ry: 0.5 });
      },
    },
    {
      id: "stock-company-description",
      chapter: "Stock Page",
      scopes: ["full", "stock"],
      title: "Quick company summary from SEC filings",
      body: "Click the info (i) button on the left of any stock header to read a plain-English company summary automatically generated from SEC filings and structured filing data. Summaries are not prepared or endorsed by the SEC; always review the linked original filing.",
      targets: () => [
        document.querySelector(".stock-overview"),
        document.querySelector(".company-description-popover"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        closeOpenRevenueDialog();
        closeHistoryPopovers();
        closeCompanyDescription();
        closeWatchlistDigest();
        driver.setSearch("", false);
        driver.setWatchlist([...DEMO_PEER_STOCKS]);
        driver.openStock("NVDA", "graph");
        const infoBtn = await cursor.waitFor(".stock-overview .company-description-toggle", 1800);
        await cursor.frameNow();
        if (infoBtn && !cursor.isCancelled()) {
          await cursor.wait(420);
          if (infoBtn.getAttribute("aria-expanded") !== "true") {
            await cursor.click(".stock-overview .company-description-toggle");
          }
          await cursor.waitFor(".company-description-popover", 1200);
          await cursor.frameNow();
        }
      },
    },
    {
      id: "stock-add-watchlist",
      chapter: "Stock Page",
      scopes: ["full", "stock"],
      title: "Save any ticker to your watchlist",
      body: "On the stock header, click Add to Watchlist so you can track that company across the platform. If you already own it, the header also shows Owned.",
      targets: () => [
        document.querySelector(".stock-overview"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        closeCompanyDescription();
        driver.setSearch("", false);
        driver.setWatchlist([...DEMO_PEER_STOCKS]);
        driver.openStock("NVDA", "graph");
        const addBtn = await cursor.waitFor(".stock-overview .stock-watchlist-button", 1800);
        await cursor.frameNow();
        if (addBtn && !cursor.isCancelled()) {
          await cursor.wait(450);
          await cursor.click(".stock-overview .stock-watchlist-button", { triggerDomClick: false });
          driver.setWatchlist((prev) => ["NVDA", ...prev.filter((tk) => tk !== "NVDA")]);
        }
      },
    },
    {
      id: "graph-signal-history",
      chapter: "Graph Tab",
      scopes: ["full", "stock"],
      title: "Current signal & signal history",
      body: "Intrisal signals are rule-based research labels. Open the history to see when the rating changed based on the data at the time. Use it alongside the chart, valuation, and Risk Outlook.",
      targets: () => [
        document.querySelector("aside.stock-snapshot dl > div:nth-child(1)"),
        document.querySelector(".stock-signal-row .signal-history-menu"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        closeOpenRevenueDialog();
        closeHistoryPopovers();
        closeCompanyDescription();
        clearChartScrub();
        driver.setWatchlist((prev) => (prev.includes("NVDA") ? prev : ["NVDA", ...DEMO_PEER_STOCKS]));
        driver.openStock("NVDA", "graph");
        await cursor.waitFor("aside.stock-snapshot dl > div:nth-child(1)", 1800);
        await cursor.frameNow();

        const sigToggle = await cursor.waitFor(".stock-signal-row .signal-history-toggle", 2200);
        if (sigToggle && !cursor.isCancelled()) {
          await cursor.wait(350);
          if (sigToggle.getAttribute("aria-expanded") !== "true") {
            await cursor.click(".stock-signal-row .signal-history-toggle");
          }
          await cursor.waitFor(".stock-signal-row .signal-history-menu", 900);
          await cursor.frameNow();
        }
      },
    },
    {
      id: "graph-signal-alert",
      chapter: "Graph Analysis",
      scopes: ["stock"],
      title: "Get notified when a signal changes",
      body: "Use Alert to follow a ticker’s signal changes. Manage individual alerts from Watchlist, and check the weekly digest on Home for a summary of changes and their reasons.",
      targets: ".stock-alert-button",
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        await cursor.waitFor(".stock-alert-button", 3500);
        await cursor.moveTo(".stock-alert-button");
      },
    },
    {
      id: "graph-risk-outlook",
      chapter: "Graph Analysis",
      scopes: ["stock"],
      title: "Check the Risk Outlook",
      body: "Open Risk Outlook for business model risk, cyclicality, and the evidence behind them. High business model risk can trigger a Sell. High cyclicality can cap a Strong Buy at Buy when the evidence points to a peak or downturn.",
      targets: () => document.querySelector(".stock-snapshot .context-trigger") ?? document.querySelector(".stock-signal-row"),
      run: async (driver, cursor) => {
        closeHistoryPopovers();
        driver.openStock("NVDA", "graph");
        await cursor.moveTo(() => document.querySelector(".stock-snapshot .context-trigger") ?? document.querySelector(".stock-signal-row"));
      },
    },
    {
      id: "graph-compare",
      chapter: "Graph Analysis",
      scopes: ["stock"],
      title: "Compare two tickers side by side",
      body: "Compare starts with the current ticker on the left. Search for a second ticker to compare prices and returns together, then review signals, valuation, fundamentals, and advanced metrics. ETFs compare with other ETFs.",
      targets: ".compare-launch",
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        await cursor.moveTo(".compare-launch");
      },
    },
    {
      id: "graph-trend-and-stats",
      chapter: "Graph Tab",
      scopes: ["full", "stock"],
      title: "Market trend, dividends & key stats",
      body: "Below the rating, check whether the price trend is Bullish or Bearish (with its flip history), plus market cap, dividend yield with payout history, latest earnings, and 52-week range.",
      targets: () => [
        document.querySelector("aside.stock-snapshot"),
        document.querySelector("aside.stock-snapshot .stock-market-trend .signal-history-menu"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        closeHistoryPopovers();
        driver.openStock("NVDA", "graph");
        await cursor.waitFor("aside.stock-snapshot", 1600);
        await cursor.frameNow();

        const trendToggle = await cursor.waitFor("aside.stock-snapshot .stock-market-trend .signal-history-toggle", 1800);
        if (trendToggle && !cursor.isCancelled()) {
          await cursor.wait(320);
          if (trendToggle.getAttribute("aria-expanded") !== "true") {
            await cursor.click("aside.stock-snapshot .stock-market-trend .signal-history-toggle");
          }
          await cursor.waitFor("aside.stock-snapshot .stock-market-trend .signal-history-menu", 800);
          await cursor.frameNow();
        }
      },
    },
    {
      id: "graph-hover",
      chapter: "Graph Tab",
      scopes: ["full", "stock"],
      title: "Hover to inspect historical prices",
      body: "The chart turns green above the starting baseline and red below it. Move across the chart to see the price, return, and rating on any date, with the 50-day and 200-day averages.",
      targets: () => [
        document.querySelector(".stock-chart-panel"),
        document.querySelector(".stock-chart-tip"),
      ],
      padding: 10,
      run: async (driver, cursor) => {
        closeHistoryPopovers();
        driver.openStock("NVDA", "graph");
        const chart = await cursor.waitFor("svg.stock-chart", 2200);
        await cursor.frameNow();
        if (chart) {
          await cursor.wait(280);
          await cursor.sweepHorizontally("svg.stock-chart", 0.2, 0.76, 1900);
        }
      },
    },
    {
      id: "graph-timeframes",
      chapter: "Graph Tab",
      scopes: ["full", "stock"],
      title: "Switch timeframes from 1M to 10Y",
      body: "Tap 1M, 3M, 6M, YTD, 1Y, 5Y, or 10Y to zoom between recent price action and longer history. MAX appears when more history is available.",
      targets: () => [
        document.querySelector(".stock-chart-menu .stock-ranges") ?? document.querySelector(".stock-chart-panel"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        clearChartScrub();
        driver.openStock("NVDA", "graph");
        await cursor.waitFor(".stock-chart-menu .stock-ranges", 1600);
        await cursor.frameNow();
        const oneM = () => findButtonByText(".stock-chart-menu .stock-ranges", "1M");
        const tenY = () => findButtonByText(".stock-chart-menu .stock-ranges", "10Y")
          ?? findButtonByText(".stock-chart-menu .stock-ranges", "MAX");
        const oneY = () => findButtonByText(".stock-chart-menu .stock-ranges", "1Y");
        if (oneM()) {
          await cursor.wait(260);
          await cursor.click(oneM);
          await cursor.wait(550);
        }
        if (!cursor.isCancelled() && tenY()) {
          await cursor.click(tenY);
          await cursor.wait(550);
        }
        if (!cursor.isCancelled() && oneY()) {
          await cursor.click(oneY);
        }
      },
    },
    {
      id: "graph-sec-filings",
      chapter: "Graph Tab",
      scopes: ["full", "stock"],
      title: "Recent SEC filings & plain-English summaries",
      body: "Below the chart, browse recent EDGAR filings filtered by Earnings, Insider trades, Company updates, Proxy statements, or Ownership, with automatically generated summaries and direct SEC.gov links. Summaries may omit material context.",
      targets: () => [
        document.querySelector("section.edgar-feed") ?? document.querySelector(".stock-analysis-pane"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        clearChartScrub();
        closeHistoryPopovers();
        driver.openStock("NVDA", "graph");
        await cursor.waitFor("section.edgar-feed", 1800);
        await cursor.frameNow();
        const earningsBtn = () => findButtonByText(".edgar-feed-filters", "Earnings");
        const allBtn = () => findButtonByText(".edgar-feed-filters", "All filings");
        if (earningsBtn() && !cursor.isCancelled()) {
          await cursor.wait(350);
          await cursor.click(earningsBtn);
          await cursor.wait(650);
        }
        if (!cursor.isCancelled() && allBtn()) {
          await cursor.click(allBtn);
        }
      },
    },
    {
      id: "valuation-ev-nopat",
      chapter: "Valuation Tab",
      scopes: ["full", "stock"],
      title: "EV/NOPAT: core business value",
      body: "EV/NOPAT compares a company’s total price tag (including debt and cash) to its real after-tax operating profit, showing if today’s price is higher or lower than its historical norm.",
      targets: () => [
        document.querySelector('.stock-analysis-panels[data-analysis="valuation"] article.valuation-history:nth-of-type(1)')
        ?? document.querySelector('.stock-analysis-panels[data-analysis="valuation"]'),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        clearChartScrub();
        driver.openStock("NVDA", "graph");
        const valTab = () => findButtonByText(".stock-analysis-switch", "Valuation");
        await cursor.waitFor(valTab, 1600);
        await cursor.frameNow();
        await cursor.click(valTab, { triggerDomClick: false });
        driver.selectAnalysis("valuation");
        await cursor.waitFor(
          '.stock-analysis-panels[data-analysis="valuation"] article.valuation-history:nth-of-type(1)',
          2400,
        );
        await cursor.frameNow();
        await cursor.moveTo(
          '.stock-analysis-panels[data-analysis="valuation"] article.valuation-history:nth-of-type(1)',
          { rx: 0.45, ry: 0.25 },
        );
      },
    },
    {
      id: "valuation-adj-pe",
      chapter: "Valuation Tab",
      scopes: ["full", "stock"],
      title: "Adjusted TTM P/E: clean earnings multiple",
      body: "Adjusted TTM P/E shows how much you pay for $1 of the past year’s profits after removing one-time accounting noise, compared against its own history.",
      targets: () => [
        document.querySelector('.stock-analysis-panels[data-analysis="valuation"] article.valuation-history:nth-of-type(2)')
        ?? document.querySelector('.stock-analysis-panels[data-analysis="valuation"]'),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "valuation");
        await cursor.waitFor(
          '.stock-analysis-panels[data-analysis="valuation"] article.valuation-history:nth-of-type(2)',
          2200,
        );
        await cursor.frameNow();
        await cursor.moveTo(
          '.stock-analysis-panels[data-analysis="valuation"] article.valuation-history:nth-of-type(2)',
          { rx: 0.45, ry: 0.25 },
        );
      },
    },
    {
      id: "valuation-overall",
      chapter: "Valuation Tab",
      scopes: ["full", "stock"],
      title: "Overall valuation verdict",
      body: "This summary combines both EV/NOPAT and Adjusted TTM P/E into one simple call: Undervalued, Fair Value, or Overvalued.",
      targets: () => [
        document.querySelector(".valuation-overall")
        ?? document.querySelector('.stock-analysis-panels[data-analysis="valuation"]'),
      ],
      padding: 14,
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "valuation");
        await cursor.waitFor(".valuation-overall", 1800);
        await cursor.frameNow();
        await cursor.moveTo(".valuation-overall", { rx: 0.4, ry: 0.5 });
      },
    },
    {
      id: "fundamental-expand",
      chapter: "Fundamental Tab",
      scopes: ["full", "stock"],
      title: "Business metrics & expandable charts",
      body: "Track core results like revenue, profit margins, earnings, and cash flow over time. Click the expand button on a chart like Revenue for a larger, detailed view.",
      targets: () => [
        document.querySelector('button.fundamental-chart-action[aria-label="Expand Revenue chart"]')
        ?? document.querySelector(".fundamental-grid > article.fundamental-card:first-child")
        ?? document.querySelector('.stock-analysis-panels[data-analysis="fundamental"]'),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        closeOpenRevenueDialog();
        driver.openStock("NVDA", "valuation");
        const fundTab = () => findButtonByText(".stock-analysis-switch", "Fundamental");
        await cursor.waitFor(fundTab, 1500);
        await cursor.frameNow();
        await cursor.click(fundTab, { triggerDomClick: false });
        driver.selectAnalysis("fundamental");

        const expandBtn = await cursor.waitFor('button.fundamental-chart-action[aria-label="Expand Revenue chart"]', 2200);
        if (expandBtn instanceof HTMLElement) expandBtn.scrollIntoView({ block: "center", inline: "nearest" });
        await cursor.frameNow();
        await cursor.moveTo(() => document.querySelector('button.fundamental-chart-action[aria-label="Expand Revenue chart"]')
          ?? document.querySelector(".fundamental-grid > article.fundamental-card:first-child"));
      },
    },
    {
      id: "advanced-kpis",
      chapter: "Advanced Tab",
      scopes: ["full", "stock"],
      title: "Explore company metrics",
      body: "Search for a KPI or reported segment revenue, select a report, or drag across a chart to compare periods. Available metrics and segments vary by company.",
      targets: () => document.querySelector(advancedPicker)
        ?? document.querySelector(".advanced-kpi-header")
        ?? document.querySelector(".stock-analysis-switch"),
      padding: 12,
      cleanup: () => closeExpanded(advancedPickerToggle),
      run: async (driver, cursor) => {
        closeOpenRevenueDialog();
        driver.openStock("NVDA", "advanced");
        const toggle = await cursor.waitFor(advancedPickerToggle, 4500);
        if (toggle?.getAttribute("aria-expanded") === "false") await cursor.click(advancedPickerToggle);
        await cursor.frameNow();
        await cursor.moveTo(advancedPicker + " button:first-of-type");
      },
    },
    {
      id: "advanced-etf",
      chapter: "ETF Research",
      scopes: ["stock"],
      title: "See what an ETF holds",
      body: "Open Advanced on an ETF to see its top holdings, concentration, and exposure by sector, geography, or market cap. Use the breakdowns to understand what drives the fund when data is available.",
      targets: () => document.querySelector(".etf-advanced .fund-switch") ?? document.querySelector(".stock-analysis-switch"),
      run: async (driver, cursor) => {
        driver.openStock("SPMO", "advanced");
        await cursor.moveTo(".etf-advanced .fund-switch");
      },
    },
    {
      id: "profile-appearance",
      chapter: "Profile",
      scopes: ["home"],
      title: "Choose light or dark appearance",
      body: "Open Profile to switch between Light and Dark. The setting applies across the platform.",
      targets: () => document.querySelector("#profileMenu.open .profile-appearance")
        ?? document.querySelector("#profileBtn"),
      cleanup: () => closeExpanded("#profileBtn"),
      run: async (driver, cursor) => {
        driver.goHome();
        const profile = await cursor.waitFor("#profileBtn");
        if (profile?.getAttribute("aria-expanded") === "false") await cursor.click("#profileBtn");
        await cursor.moveTo("#profileMenu.open .profile-appearance");
      },
    },
    {
      id: "home-return-and-nav",
      chapter: "Navigation",
      scopes: ["full", "home"],
      title: "Switch sections from the navigation dock",
      body: showLearn ? "Back on Home, your saved stocks stay in your watchlist. Use the navigation dock to open Holdings, Watchlist, Research, Simulation, or Learn." : "Back on Home, your saved stocks stay in your watchlist. Use the navigation dock to open Holdings, Watchlist, Research, or Simulation.",
      targets: () => [
        document.querySelector("#navDock"),
        ...Array.from(document.querySelectorAll("#navList .nav-label")),
      ],
      padding: 14,
      run: async (driver, cursor) => {
        closeOpenRevenueDialog();
        closeSignalHistoryFilters();
        driver.setWatchlist((prev) => ["NVDA", ...prev.filter((tk) => tk !== "NVDA" && DEMO_PEER_STOCKS.includes(tk))]);
        driver.goHome();
        setNavLabelsForced(true);
        await cursor.waitFor("#navDock", 1000);
        await cursor.frameNow();
        for (const sec of ["holdings", "watchlist", "strong-buys", "simulation", "learn"] as const) {
          if (sec === "learn" && !showLearn) continue;
          if (cursor.isCancelled()) return;
          await cursor.moveTo(`#navList a[data-section="${sec}"]`);
          await cursor.wait(380);
        }
      },
    },
    {
      id: "home-strong-buys",
      chapter: "Research",
      scopes: ["full", "strong-buys"],
      title: "Scan the market in Research",
      body: "Filter by signal, business model risk, sector, or growth. Sort by market cap, undervalued, or revenue growth. Open Investor Portfolios to explore holdings from quarterly 13F filings.",
      targets: () => [
        document.querySelector("article.strong-buys-panel") ?? document.querySelector('#navList a[data-section="strong-buys"]'),
        document.querySelector("#signalHistoryFilters"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        setNavLabelsForced(false);
        driver.setSearch("", false);
        await cursor.click('#navList a[data-section="strong-buys"]', { triggerDomClick: false });
        driver.goSection("strong-buys");
        const filterBtn = await cursor.waitFor("button.signal-history-filter-button", 4000);
        await cursor.frameNow();
        if (filterBtn && !cursor.isCancelled()) {
          await cursor.wait(360);
          if (filterBtn.getAttribute("aria-expanded") !== "true") {
            await cursor.click("button.signal-history-filter-button");
          }
          await cursor.waitFor("#signalHistoryFilters", 900);
          await cursor.frameNow();
        }
      },
    },
    {
      id: "learn-resources",
      chapter: "Learn",
      scopes: ["full", "learn"],
      title: "Visual decks in Learn",
      body: "Visit Learn anytime to browse beginner-friendly decks by category, each packed with short visual lessons on market basics, valuation, and financials.",
      targets: () => [
        document.querySelector(".learn-gallery") ?? document.querySelector("#panels"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        closeSignalHistoryFilters();
        setNavLabelsForced(false);
        await cursor.click('#navList a[data-section="learn"]', { triggerDomClick: false });
        driver.goSection("learn");
        // If a lesson reader is already open (e.g. page walkthrough on Learn), return to the gallery first.
        const backBtn = document.querySelector<HTMLButtonElement>(".learn-reader button");
        if (backBtn && /all lessons/i.test(backBtn.textContent ?? "")) {
          backBtn.click();
        }
        await cursor.waitFor(".learn-gallery", 1600);
        await cursor.frameNow();
        await cursor.moveTo('nav[aria-label="Filter lessons by category"] button:nth-child(2)', { rx: 0.5, ry: 0.5 });
      },
    },
    {
      id: "learn-visual-demo",
      chapter: "Learn",
      scopes: ["full", "learn"],
      title: "Looping visual demos & plain-English guides",
      body: "Click any card to open a looping visual demo paired with plain-English explanations, why the concept matters, and how to read it on Intrisal.",
      targets: () => [
        document.querySelector(".learn-reader") ?? document.querySelector(".learn-gallery") ?? document.querySelector("#panels"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        driver.goSection("learn");
        const existingReader = document.querySelector(".learn-reader");
        if (!existingReader) {
          const firstTile = await cursor.waitFor('.learn-gallery button[id^="learn-tile-"]', 1600);
          await cursor.frameNow();
          if (firstTile && !cursor.isCancelled()) {
            await cursor.wait(340);
            await cursor.click('.learn-gallery button[id^="learn-tile-"]');
          }
        }
        await cursor.waitFor(".learn-reader", 1400);
        await cursor.frameNow();
        await cursor.moveTo(".learn-reader article", { rx: 0.5, ry: 0.35 });
      },
    },
    {
      id: "sim-add-watchlist",
      chapter: "Simulation",
      scopes: ["full", "simulation"],
      title: "Import your watchlist into Simulation",
      body: "Simulation lets you test how a portfolio would have performed historically. Open Add and choose Add Watchlist to load your saved stocks.",
      targets: () => [
        document.querySelector("button.sim-watchlist-button"),
        document.querySelector(".sim-holdings"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        driver.setWatchlist((prev) => {
          const base = prev.length ? prev : DEMO_PEER_STOCKS.slice(0, 3);
          return ["NVDA", ...base.filter((tk) => tk !== "NVDA")].slice(0, 4);
        });
        driver.setSim({ capital: 10_000, holdings: [], range: "5Y" });
        await cursor.click('#navList a[data-section="simulation"]', { triggerDomClick: false });
        driver.goSection("simulation");
        const addWatchBtn = await cursor.waitFor("button.sim-watchlist-button", 2200);
        await cursor.frameNow();
        if (addWatchBtn && !cursor.isCancelled()) {
          await cursor.wait(420);
          await cursor.click("button.sim-watchlist-button");
          const watchlistOption = await cursor.waitFor(".sim-add-options:popover-open [data-add-watchlist]", 800);
          if (watchlistOption && !cursor.isCancelled()) {
            await cursor.click(".sim-add-options:popover-open [data-add-watchlist]");
          }
          await cursor.wait(700);
          await cursor.frameNow();
        }
      },
    },
    {
      id: "sim-capital",
      chapter: "Simulation",
      scopes: ["full", "simulation"],
      title: "Set your starting investment amount",
      body: "Enter how much money you want to start with, such as $10,000, to see historical dollar growth and annual returns.",
      targets: () => [
        document.querySelector(".sim-capital-block") ?? document.querySelector("#simCapital"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        driver.goSection("simulation");
        await cursor.waitFor("#simCapital", 1600);
        driver.setSim((prev) => ({ ...prev, capital: 10_000 }));
        await cursor.frameNow();
        await cursor.moveTo("#simCapital", { rx: 0.5, ry: 0.5 });
      },
    },
    {
      id: "sim-allocate-percent",
      chapter: "Simulation",
      scopes: ["full", "simulation"],
      title: "Add tickers & set portfolio percentages",
      body: "Search by company name or ticker, select an investment, and drag its slider to set its share of your portfolio.",
      targets: () => [
        document.querySelector(".sim-add-row"),
        document.querySelector(".sim-holdings"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        driver.goSection("simulation");
        driver.setSim({
          capital: 10_000,
          holdings: [{ ticker: "NVDA", amount: 2_000 }],
          range: "5Y",
        });
        const slider = await cursor.waitFor('input.sim-holding-slider[aria-label="NVDA allocation percent"]', 1600);
        await cursor.frameNow();
        if (slider && !cursor.isCancelled()) {
          await cursor.moveTo('input.sim-holding-slider[aria-label="NVDA allocation percent"]', { rx: 0.2, ry: 0.5 });
          await cursor.wait(300);
          for (const amt of [4_500, 7_500, 10_000]) {
            if (cursor.isCancelled()) return;
            driver.setSim((prev) => ({ ...prev, holdings: [{ ticker: "NVDA", amount: amt }] }));
            await cursor.wait(260);
          }
          await cursor.moveTo('input.sim-holding-slider[aria-label="NVDA allocation percent"]', { rx: 0.92, ry: 0.5 });
        }
      },
    },
    {
      id: "sim-custom-range",
      chapter: "Simulation",
      scopes: ["simulation"],
      title: "Choose a custom timeframe",
      body: "Pick a preset or choose Custom to set a start and end date. The earliest selectable date depends on the price history available for the holdings in the simulation.",
      targets: ".sim-ranges, .sim-custom-dates",
      run: async (driver, cursor) => {
        driver.goSection("simulation");
        await cursor.waitFor(".sim-ranges");
        if (cursor.isCancelled()) return;
        driver.setSim((prev) => ({ ...prev, range: "Custom" }));
        await cursor.moveTo(".sim-custom-dates input");
      },
    },
    {
      id: "sim-market-check",
      chapter: "Simulation",
      scopes: ["simulation"],
      title: "Check whether you are beating the market",
      body: "Are you beating the market? compares your own investment history with a benchmark, using the currency and dates you choose.",
      targets: () => findButtonByText("body", "Are you beating the market?")
        ?? document.querySelector(".sim-ranges"),
      run: async (driver, cursor) => {
        driver.goSection("simulation");
        await cursor.moveTo(() => findButtonByText("body", "Are you beating the market?"));
      },
    },
    {
      id: "sim-benchmark-spy",
      chapter: "Simulation",
      scopes: ["full", "simulation"],
      title: "Compare against the S&P 500 (SPY)",
      body: "Choose SPY from the Benchmark dropdown to see whether your portfolio would have outperformed a standard S&P 500 index fund.",
      targets: () => [
        document.querySelector(".sim-benchmark-select"),
        document.querySelector(".sim-metrics"),
        document.querySelector(".sim-vs-spy"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        driver.goSection("simulation");
        driver.setSim({
          capital: 10_000,
          holdings: [{ ticker: "NVDA", amount: 10_000 }],
          range: "5Y",
        });
        const bench = await cursor.waitFor(".sim-benchmark-select", 1600);
        await cursor.frameNow();
        if (bench && !cursor.isCancelled()) {
          await cursor.wait(400);
          await cursor.click(".sim-benchmark-select", { triggerDomClick: false });
          driver.setSim((prev) => ({ ...prev, benchmark: "SPY" }));
          await cursor.wait(350);
          await cursor.frameNow();
        }
      },
    },
    {
      id: "sim-recurring-contributions",
      chapter: "Simulation",
      scopes: ["simulation"],
      title: "Model recurring contributions",
      body: "Add a recurring amount and choose how often to contribute. The simulation includes those deposits alongside your starting investment.",
      targets: ".sim-dca-block",
      run: async (driver, cursor) => {
        driver.goSection("simulation");
        await cursor.moveTo(".sim-dca-cadence");
      },
    },
    {
      id: "sim-entry-exit",
      chapter: "Simulation",
      scopes: ["simulation"],
      title: "Choose when a simulated trade happens",
      body: "Use Entry and Exit on a holding to pick historical trade dates. You can choose a closing price date or use one of the recent signal changes shown in the picker.",
      targets: () => document.querySelector(".sim-entry-menu") ?? document.querySelector(".sim-entry-toggle"),
      cleanup: () => closeExpanded(".sim-entry-toggle"),
      run: async (driver, cursor) => {
        driver.goSection("simulation");
        driver.setSim(prev => prev.holdings.length ? prev : {
          ...prev, capital: 10_000, holdings: [{ ticker: "NVDA", amount: 10_000 }],
        });
        const selector = ".sim-entry-toggle";
        const entry = await cursor.waitFor(selector, 3500);
        if (entry?.getAttribute("aria-expanded") === "false") await cursor.click(selector);
        await cursor.frameNow();
      },
    },
    {
      id: "sim-follow-signals",
      chapter: "Simulation",
      scopes: ["simulation"],
      title: "Try your signal rules",
      body: "Follow Intrisal signals shows signal-based trades and compares that result with the same portfolio if you had not followed the signals. Choose which signals trigger buys or sells.",
      targets: () => document.querySelector(".sim-signal-picker") ?? document.querySelector(".sim-signal-toggle"),
      cleanup: () => {
        const toggle = document.querySelector<HTMLInputElement>('.sim-signal-toggle input[data-tour-enabled]');
        if (toggle) {
          delete toggle.dataset.tourEnabled;
          if (toggle.checked) toggle.click();
        }
      },
      run: async (driver, cursor) => {
        driver.goSection("simulation");
        driver.setSim(prev => prev.holdings.length ? prev : {
          ...prev, capital: 10_000, holdings: [{ ticker: "NVDA", amount: 10_000 }],
        });
        const selector = ".sim-signal-toggle input:not(:disabled)";
        const input = await cursor.waitFor(selector, 3500);
        if (input instanceof HTMLInputElement && !input.checked && await cursor.click(selector)) {
          input.dataset.tourEnabled = "true";
        }
        if (await cursor.waitFor(".sim-signal-picker", 5000)) {
          await cursor.moveTo(".sim-signal-picker");
        }
      },
    },
    {
      id: "sim-save-preset",
      chapter: "Simulation",
      scopes: ["full", "simulation"],
      title: "Save portfolios into presets",
      body: "Click Save to store your portfolio mix into slot I, II, or III so you can compare different strategies anytime.",
      targets: () => [
        document.querySelector(".sim-presets"),
        document.querySelector("#sim-preset-save-menu"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        driver.goSection("simulation");
        driver.setSim({
          capital: 10_000,
          holdings: [{ ticker: "NVDA", amount: 10_000 }],
          range: "5Y",
          benchmark: "SPY",
        });
        const saveBtn = await cursor.waitFor("button.sim-preset-save", 1600);
        await cursor.frameNow();
        if (saveBtn && !cursor.isCancelled()) {
          await cursor.wait(350);
          await cursor.click("button.sim-preset-save");
          const slotOne = await cursor.waitFor(".sim-preset-save-options > button.sim-preset-save-option:nth-child(1)", 900);
          await cursor.frameNow();
          if (slotOne && !cursor.isCancelled()) {
            await cursor.wait(550);
            await cursor.click(".sim-preset-save-options > button.sim-preset-save-option:nth-child(1)");
          }
        }
      },
    },
    {
      id: "watchlist-overview",
      chapter: "Watchlist",
      scopes: ["full", "watchlist"],
      title: "Compare your saved stocks",
      body: "Compare saved stocks by price, signal, valuation, business model risk, and adjusted P/E. Use Search to find a name, and Alert to follow signal changes.",
      targets: () => [
        document.querySelector(".watch-table-wrap") ?? document.querySelector("table.watch-table"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        driver.setWatchlist(["NVDA", ...DEMO_PEER_STOCKS.slice(0, 5)]);
        await cursor.click('#navList a[data-section="watchlist"]', { triggerDomClick: false });
        driver.openMyStocks("watchlist");
        await cursor.waitFor("table.watch-table", 1800);
        const wrap = document.querySelector<HTMLElement>(".watch-table-wrap");
        if (wrap && wrap.scrollWidth > wrap.clientWidth + 8) {
          wrap.scrollTo({ left: 0, behavior: "instant" });
          await cursor.wait(450);
          if (!cursor.isCancelled()) wrap.scrollTo({ left: wrap.scrollWidth, behavior: "smooth" });
          await cursor.wait(900);
        }
        await cursor.frameNow();
        await cursor.moveTo(() => document.querySelector(".watch-table-wrap") ?? document.querySelector("table.watch-table thead"));
      },
    },
    {
      id: "watchlist-edit-remove",
      chapter: "Watchlist",
      scopes: ["full", "watchlist"],
      title: "Edit & remove stocks anytime",
      body: "Click Edit at the top-left of the table, then tap the minus icon next to any company you want to remove.",
      targets: () => [
        document.querySelector(".watch-table-wrap") ?? document.querySelector("article.watch-panel"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        driver.openMyStocks("watchlist");
        driver.setWatchlist(["NVDA", ...DEMO_PEER_STOCKS.slice(0, 5)]);
        document.querySelector<HTMLElement>(".watch-table-wrap")?.scrollTo({ left: 0, behavior: "instant" });
        const editBtn = await cursor.waitFor("button.watch-table-edit", 1600);
        await cursor.frameNow();
        if (editBtn && !cursor.isCancelled()) {
          if ((editBtn.textContent ?? "").trim() === "Edit") {
            await cursor.wait(350);
            await cursor.click("button.watch-table-edit");
            await cursor.wait(550);
          }
          const removePeer = () =>
            document.querySelector<HTMLElement>('button.watch-row-remove:not([aria-label*="NVDA"])');
          const rmBtn = await cursor.waitFor(removePeer, 900);
          if (rmBtn && !cursor.isCancelled()) {
            await cursor.click(removePeer);
            await cursor.wait(500);
          }
        }
      },
    },
    {
      id: "holdings-overview",
      chapter: "Holdings",
      scopes: ["full", "holdings"],
      title: "See value, gain, and target allocation",
      body: "The overview shows market value, unrealized gain, and how much of the portfolio is assigned to targets. The breakdown shows each holding’s share.",
      targets: () => document.querySelector(".hold-overview") ?? document.querySelector("article.holdings-panel"),
      padding: 12,
      run: async (driver, cursor) => {
        closeHoldingsMenus();
        await cursor.click('#navList a[data-section="holdings"]', { triggerDomClick: false });
        driver.openMyStocks("holdings");
        await cursor.waitFor("article.holdings-panel", 2400);
        await cursor.frameNow();
        await cursor.moveTo(() => document.querySelector(".hold-overview") ?? document.querySelector("article.holdings-panel"));
      },
    },
    {
      id: "holdings-positions",
      chapter: "Holdings",
      scopes: ["full", "holdings"],
      title: "Compare weight with your target",
      body: "Each position shows its current weight and target. Under target or over target appears only after that target is set.",
      targets: () => document.querySelector(".hold-position") ?? document.querySelector(".hold-book"),
      padding: 12,
      run: async (driver, cursor) => {
        driver.openMyStocks("holdings");
        await cursor.waitFor(".hold-position", 2000);
        await cursor.frameNow();
        await cursor.moveTo(".hold-position");
      },
    },
    {
      id: "holdings-import",
      chapter: "Holdings",
      scopes: ["full", "holdings"],
      title: "Import a screenshot or CSV",
      body: "Import holdings can read a brokerage screenshot on this device or a CSV with ticker and shares. Review every row before it is saved.",
      targets: () => holdingsImportButton() ?? document.querySelector(".hold-position-actions"),
      padding: 12,
      run: async (driver, cursor) => {
        closeHoldingsMenus();
        driver.openMyStocks("holdings");
        const button = await cursor.waitFor(holdingsImportButton, 4000);
        if (button instanceof HTMLElement) button.scrollIntoView({ block: "center", inline: "nearest" });
        await cursor.frameNow();
        await cursor.moveTo(holdingsImportButton);
      },
    },
    {
      id: "holdings-add",
      chapter: "Holdings",
      scopes: ["holdings"],
      title: "Add a holding, cash, or your watchlist",
      body: "Use Add to enter a holding or cash, or to bring in watchlist names. You can edit shares, average price, and target later.",
      targets: () => document.querySelector(".hold-add-options[data-open='true']") ?? document.querySelector(".hold-add-trigger"),
      padding: 12,
      cleanup: () => closeHoldingsAddMenu(),
      run: async (driver, cursor) => {
        closeHoldingsMenus();
        driver.openMyStocks("holdings");
        const add = await cursor.waitFor(".hold-add-trigger", 1800);
        if (add?.getAttribute("aria-expanded") !== "true") await cursor.click(".hold-add-trigger");
        await cursor.waitFor(".hold-add-options[data-open='true']", 900);
        await cursor.frameNow();
        await cursor.moveTo(".hold-add-options[data-open='true']");
      },
    },
    {
      id: "mystocks-holdings",
      chapter: "Holdings",
      scopes: ["full", "holdings"],
      title: "Choose which holdings columns to show",
      body: "Use View to show or hide Value, Gain, Weight, Adjusted TTM P/E, Target, Signals, and Business model risk.",
      targets: () => [
        document.querySelector(".hold-columns-picker[data-open='true']")
        ?? document.querySelector(".hold-columns-toggle")
        ?? document.querySelector('#navList a[data-section="holdings"]'),
      ],
      padding: 12,
      cleanup: () => closeHoldingsColumns(),
      run: async (driver, cursor) => {
        closeHoldingsMenus();
        driver.openMyStocks("holdings");
        const toggle = await cursor.waitFor(".hold-columns-toggle", 2000);
        if (toggle?.getAttribute("aria-expanded") !== "true") await cursor.click(".hold-columns-toggle");
        const picker = await cursor.waitFor(".hold-columns-picker[data-open='true']", 900);
        if (picker instanceof HTMLElement) picker.scrollIntoView({ block: "nearest", inline: "nearest" });
        await cursor.frameNow();
        await cursor.moveTo(() => document.querySelector(".hold-columns-picker[data-open='true']") ?? document.querySelector(".hold-columns-toggle"));
      },
    },
    {
      id: "holdings-action-plan",
      chapter: "Holdings",
      scopes: ["holdings"],
      title: "Plan buys from cash or targets",
      body: "Action plan calculates buys to deploy cash or move positions toward the targets you set.",
      targets: ".hold-plan-trigger",
      run: async (driver, cursor) => {
        closeHoldingsMenus();
        driver.openMyStocks("holdings");
        const plan = await cursor.waitFor(".hold-plan-trigger", 1800);
        if (plan instanceof HTMLElement) plan.scrollIntoView({ block: "center", inline: "nearest" });
        await cursor.frameNow();
        await cursor.moveTo(".hold-plan-trigger");
      },
    },
    {
      id: "holdings-storage",
      chapter: "Holdings",
      scopes: ["holdings"],
      title: "Your holdings stay private to your account",
      body: "Holdings open when you are signed in. They are encrypted for your account, and there is no separate holdings password. Another browser can open them after you approve that device.",
      targets: ".hold-main-head",
      run: async (driver, cursor) => {
        closeHoldingsMenus();
        driver.openMyStocks("holdings");
        await cursor.waitFor(".hold-main-head", 1800);
        await cursor.moveTo(".hold-main-head");
      },
    },
    {
      id: "holdings-backtest",
      chapter: "Holdings",
      scopes: ["full", "holdings"],
      title: "Send this portfolio to Simulation",
      body: "Simulation loads this portfolio’s value and stock weights so you can see how that allocation would have performed historically.",
      targets: () => document.querySelector("#simCapital") ?? document.querySelector(".hold-backtest-trigger"),
      run: async (driver, cursor) => {
        closeHoldingsMenus();
        driver.openMyStocks("holdings");
        const selector = ".hold-backtest-trigger:not(:disabled)";
        if (await cursor.waitFor(selector, 5000)) {
          await cursor.click(selector);
          await cursor.waitFor("#simCapital", 2400);
          await cursor.frameNow();
          await cursor.moveTo("#simCapital");
        } else {
          await cursor.moveTo(".hold-backtest-trigger");
        }
      },
    },
    {
      id: "watchlist-dock-pill",
      chapter: "Watchlist Shortcut",
      scopes: ["full"],
      title: "Quick-jump from the 8-stock side pill",
      body: "On stock and tool pages, your 8 most recent stocks sit in a side pill. Click its Watchlist button to jump straight to Watchlist.",
      targets: () => [
        document.querySelector(".watch-strip"),
      ],
      padding: 12,
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        const pillBtn = await cursor.waitFor(".watch-strip .list-tile", 1800);
        await cursor.frameNow();
        if (pillBtn && !cursor.isCancelled()) {
          await cursor.wait(550);
          await cursor.click(".watch-strip .list-tile", { triggerDomClick: false });
          await cursor.wait(450);
          driver.openMyStocks("watchlist");
          await cursor.waitFor("article.watch-panel", 1200);
          await cursor.frameNow();
        }
      },
    },
    {
      id: "finish-help-icon",
      chapter: "Help Anytime",
      scopes: ["full", "home"],
      title: "Replay any page’s walkthrough from Help",
      body: "Click the \"?\" button in the top-right corner anytime to replay the walkthrough for the page you are on.",
      targets: "#helpBtn",
      padding: 12,
      run: async (driver, cursor) => {
        closeOpenRevenueDialog();
        closeCompanyDescription();
        closeSignalHistoryFilters();
        setNavLabelsForced(false);
        driver.goHome();
        await cursor.waitFor("#helpBtn", 1200);
        await cursor.frameNow();
        await cursor.moveTo("#helpBtn", { rx: 0.5, ry: 0.5 });
      },
    },
  ];
}

function unionRects(elements: Element[], pad: number, hudOnTop = false): RectBox | null {
  let minLeft = Infinity;
  let minTop = Infinity;
  let maxRight = -Infinity;
  let maxBottom = -Infinity;

  for (const el of elements) {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    minLeft = Math.min(minLeft, r.left);
    minTop = Math.min(minTop, r.top);
    maxRight = Math.max(maxRight, r.right);
    maxBottom = Math.max(maxBottom, r.bottom);
  }

  if (!Number.isFinite(minLeft)) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const effectivePad = vw <= 640 ? Math.min(pad, 8) : pad;
  const clearance = getStageClearance(hudOnTop);
  const left = Math.max(6, minLeft - effectivePad);
  const top = Math.max(clearance.top - 8, minTop - effectivePad);
  const right = Math.min(vw - 6, maxRight + effectivePad);
  const chromeTarget = elements.some((el) => el.closest("#navDock, .sidenav, .watch-dock, .watch-strip"));
  const bottomLimit = hudOnTop && chromeTarget ? vh - 4 : vh - clearance.bottom + 8;
  const bottom = Math.min(bottomLimit, maxBottom + effectivePad);

  if (right <= left || bottom <= top) return null;

  return {
    left,
    top,
    width: Math.max(28, right - left),
    height: Math.max(28, bottom - top),
  };
}

export function WalkthroughTour({
  open,
  scope,
  driver,
  allowSkip = true,
  onClose,
  showLearn = true,
}: {
  open: boolean;
  scope: WalkthroughScope;
  driver: WalkthroughDriver;
  allowSkip?: boolean;
  onClose: () => void;
  showLearn?: boolean;
}) {
  const allSteps = useMemo(() => buildSteps(showLearn).filter((step) => showLearn || !step.scopes.includes("learn")), [showLearn]);
  const steps = useMemo(
    () => scope === "quick" ? buildQuickSteps(showLearn) : scope === "full" ? allSteps : allSteps.filter((s) => s.scopes.includes(scope)),
    [allSteps, scope, showLearn],
  );

  const [stepIndex, setStepIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<RectBox | null>(null);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number; visible: boolean; clicking: boolean }>({
    x: 0,
    y: 0,
    visible: false,
    clicking: false,
  });

  const driverRef = useRef(driver);
  driverRef.current = driver;

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
    return () => {
      closeOpenRevenueDialog();
      closeHistoryPopovers();
      closeCompanyDescription();
      closeSignalHistoryFilters();
      closeWatchlistDigest();
      closeHoldingsMenus();
      clearChartScrub();
      setNavLabelsForced(false);
    };
  }, [open, scope]);

  const currentStep = steps[Math.min(stepIndex, Math.max(0, steps.length - 1))] ?? null;
  const [hudOnTop, setHudOnTop] = useState(false);
  const hudOnTopRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    hudOnTopRef.current = false;
    setHudOnTop(false);
  }, [open, stepIndex]);

  const measureTarget = useCallback(() => {
    if (!open || !currentStep) {
      setSpotlight(null);
      return;
    }
    const elements = resolveElements(currentStep.targets);
    const mobile = window.innerWidth <= 900;
    const hud = document.querySelector(".walkthrough-hud")?.getBoundingClientRect();
    const lifted = hudOnTopRef.current;
    const lift = mobile && elements.some((el) => {
      const rect = el.getBoundingClientRect();
      if (el.closest("#navDock, .sidenav, .watch-dock, .watch-strip, dialog")) return true;
      const compact = rect.height > 0 && rect.height <= 200;
      const hudLine = lifted ? window.innerHeight - mobileBottomChrome() - 8 : (hud?.top ?? window.innerHeight);
      return compact && rect.bottom > hudLine + 4 && rect.top < window.innerHeight;
    });
    if (lift !== lifted) {
      hudOnTopRef.current = lift;
      setHudOnTop(lift);
    }
    const box = unionRects(elements, currentStep.padding ?? 12, lift);
    setSpotlight(box);
  }, [open, currentStep]);

  // Automatically frame the active target inside the dedicated stage between top & bottom bars.
  const autoFrameStage = useCallback(async () => {
    if (!open || !currentStep) return;
    const elements = resolveElements(currentStep.targets);
    if (!elements.length) return;

    let minTop = Infinity;
    let maxBottom = -Infinity;
    for (const el of elements) {
      const st = window.getComputedStyle(el);
      if (st.position === "fixed") continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      minTop = Math.min(minTop, r.top);
      maxBottom = Math.max(maxBottom, r.bottom);
    }

    if (!Number.isFinite(minTop)) {
      measureTarget();
      return;
    }

    const clearance = getStageClearance(hudOnTopRef.current);
    const stageTop = clearance.top + 8;
    const stageBottom = window.innerHeight - clearance.bottom - 8;
    const stageHeight = Math.max(160, stageBottom - stageTop);
    const targetHeight = maxBottom - minTop;

    let deltaY = 0;
    if (targetHeight <= stageHeight) {
      if (minTop < stageTop || maxBottom > stageBottom) {
        const stageCenter = stageTop + stageHeight / 2;
        const targetCenter = minTop + targetHeight / 2;
        deltaY = targetCenter - stageCenter;
      }
    } else {
      // Align the top of taller panels cleanly right below the stage header.
      deltaY = minTop - stageTop;
    }

    if (Math.abs(deltaY) > 6) {
      scrollTourTo(tourScrollTop() + deltaY);
      await new Promise<void>((r) => window.setTimeout(r, 340));
    }
    measureTarget();
  }, [open, currentStep, measureTarget]);

  // Block manual wheel / touch scrolling so the tour feels like a locked, self-driving screen.
  useEffect(() => {
    if (!open) return;
    const blockScroll = (ev: Event) => {
      const t = ev.target instanceof Element ? ev.target : null;
      if (t?.closest(".walkthrough-hud")) return;
      ev.preventDefault();
    };
    window.addEventListener("wheel", blockScroll, { passive: false });
    window.addEventListener("touchmove", blockScroll, { passive: false });
    return () => {
      window.removeEventListener("wheel", blockScroll);
      window.removeEventListener("touchmove", blockScroll);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !currentStep) return;
    let cancelled = false;
    const timers = new Set<number>();

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(() => {
          timers.delete(id);
          resolve();
        }, ms);
        timers.add(id);
      });

    const waitFor = async (selector: string | (() => Element | null), timeoutMs = 1800) => {
      const start = performance.now();
      while (!cancelled && performance.now() - start < timeoutMs) {
        const found = querySingle(selector);
        if (found) {
          const r = found.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) return found;
        }
        await wait(65);
      }
      return cancelled ? null : querySingle(selector);
    };

    const frameNow = async () => {
      if (cancelled) return;
      await autoFrameStage();
    };

    const moveTo = async (
      selector: string | (() => Element | null),
      offset?: { rx?: number; ry?: number },
    ) => {
      const el = await waitFor(selector, 1300);
      if (!el || cancelled) return null;
      const bounds = el.getBoundingClientRect();
      if (bounds.left < 0 || bounds.right > window.innerWidth) {
        el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
      }
      await autoFrameStage();
      if (cancelled) return null;
      const rect = el.getBoundingClientRect();
      const rx = offset?.rx ?? 0.5;
      const ry = offset?.ry ?? 0.5;
      setCursorPos({
        x: rect.left + rect.width * rx,
        y: rect.top + rect.height * ry,
        visible: true,
        clicking: false,
      });
      measureTarget();
      await wait(760);
      measureTarget();
      return cancelled ? null : el;
    };

    const click = async (
      selector: string | (() => Element | null),
      opts?: { triggerDomClick?: boolean },
    ) => {
      const el = await moveTo(selector);
      if (!el || cancelled) return null;
      await wait(200);
      if (cancelled) return null;
      setCursorPos((prev) => ({ ...prev, clicking: true }));
      await wait(230);
      if (!cancelled && (opts?.triggerDomClick ?? true) && el instanceof HTMLElement) {
        el.click();
      }
      await wait(300);
      if (!cancelled) {
        setCursorPos((prev) => ({ ...prev, clicking: false }));
        measureTarget();
      }
      return cancelled ? null : el;
    };

    const sweepHorizontally = async (
      selector: string,
      fromRatio: number,
      toRatio: number,
      durationMs = 1850,
    ) => {
      const el = await waitFor(selector, 1600);
      if (!el || cancelled) return;
      await autoFrameStage();
      const rect = el.getBoundingClientRect();
      const y = rect.top + rect.height * 0.46;
      const stepsCount = 26;
      const stepWait = Math.max(32, Math.round(durationMs / stepsCount));
      for (let i = 0; i <= stepsCount; i++) {
        if (cancelled) return;
        const t = i / stepsCount;
        const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const ratio = fromRatio + (toRatio - fromRatio) * eased;
        const x = rect.left + rect.width * ratio;
        setCursorPos({ x, y, visible: true, clicking: false });
        el.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: x, clientY: y }));
        measureTarget();
        await wait(stepWait);
      }
      measureTarget();
    };

    const cursorApi: CursorAction = {
      moveTo,
      click,
      sweepHorizontally,
      wait,
      waitFor,
      frameNow,
      isCancelled: () => cancelled,
    };

    setCursorPos((prev) => ({
      x: prev.x || window.innerWidth * 0.5,
      y: prev.y || window.innerHeight * 0.42,
      visible: false,
      clicking: false,
    }));

    void (async () => {
      try {
        await currentStep.run(driverRef.current, cursorApi);
      } finally {
        if (!cancelled) {
          await autoFrameStage();
        }
      }
    })();

    const poll = window.setInterval(measureTarget, 150);
    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);
    document.body.addEventListener("scroll", measureTarget, { passive: true });

    return () => {
      cancelled = true;
      currentStep.cleanup?.();
      timers.forEach((id) => window.clearTimeout(id));
      window.clearInterval(poll);
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
      document.body.removeEventListener("scroll", measureTarget);
    };
  }, [open, stepIndex, currentStep, measureTarget, autoFrameStage]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key === "Escape") {
        ev.preventDefault();
        if (allowSkip) onClose();
      } else if (ev.key === "ArrowRight") {
        ev.preventDefault();
        setStepIndex((idx) => {
          if (idx >= steps.length - 1) {
            onClose();
            return idx;
          }
          return idx + 1;
        });
      } else if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        setStepIndex((idx) => Math.max(0, idx - 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, steps.length, allowSkip, onClose]);

  if (!open || !currentStep) return null;

  const isLast = stepIndex >= steps.length - 1;
  const progressPct = ((stepIndex + 1) / steps.length) * 100;

  return (
    <div className="walkthrough-layer" role="dialog" aria-modal="true" aria-label="Intrisal interactive walkthrough">
      <div className="walkthrough-shield" aria-hidden="true" />

      {spotlight ? (
        <div
          className="walkthrough-spotlight"
          aria-hidden="true"
          style={{
            transform: `translate3d(${spotlight.left}px, ${spotlight.top}px, 0)`,
            width: `${spotlight.width}px`,
            height: `${spotlight.height}px`,
          }}
        />
      ) : (
        <div className="walkthrough-backdrop-fallback" aria-hidden="true" />
      )}

      {/* Top dedicated showcase strip */}
      <header className="walkthrough-topbar">
        <div className="walkthrough-topbar-left">
          <span className="walkthrough-demo-pill">Interactive Demo</span>
          <span className="walkthrough-topbar-sub">Your account won’t be changed</span>
        </div>
        {!allowSkip && (
          <span className="walkthrough-topbar-required">Complete the tour to continue</span>
        )}
      </header>

      {cursorPos.visible ? (
        <div
          className={"walkthrough-cursor" + (cursorPos.clicking ? " is-clicking" : "")}
          aria-hidden="true"
          style={{ transform: `translate3d(${cursorPos.x}px, ${cursorPos.y}px, 0)` }}
        >
          <span className="walkthrough-cursor-ripple" />
          <svg viewBox="0 0 28 28" width="27" height="27" fill="none">
            <path
              d="M5.5 3.8 22.2 12.1c1.1.55.92 2.18-.28 2.48l-6.35 1.56-3.22 6.03c-.57 1.07-2.16.86-2.44-.32L4.15 5.3c-.24-1.02.42-1.95 1.35-1.5Z"
              fill="currentColor"
              stroke="rgba(10, 12, 18, 0.9)"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      ) : null}

      {/* Dedicated bottom HUD bar — lifts to top on mobile when spotlighting bottom navigation */}
      <aside className={"walkthrough-hud" + (hudOnTop ? " is-top" : "")}>
        <div className="walkthrough-progress" aria-hidden="true">
          <span style={{ width: `${progressPct}%` }} />
        </div>

        <div className="walkthrough-hud-main">
          <div className="walkthrough-hud-copy" aria-live="polite" aria-atomic="true">
            <div className="walkthrough-card-top">
              <span className="walkthrough-chapter">{currentStep.chapter}</span>
              <span className="walkthrough-counter">
                {stepIndex + 1} / {steps.length}
              </span>
            </div>
            <h3 className="walkthrough-title">{currentStep.title}</h3>
            <p className="walkthrough-body">{currentStep.body}</p>
          </div>

          <div className="walkthrough-nav-btns">
            {allowSkip && (
              <button type="button" className="walkthrough-skip" onClick={onClose}>Skip tour</button>
            )}
            {stepIndex > 0 ? (
              <button
                type="button"
                className="walkthrough-btn-secondary"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              >
                Back
              </button>
            ) : null}
            <button
              type="button"
              className="walkthrough-btn-primary"
              onClick={() => {
                if (isLast) onClose();
                else setStepIndex((i) => Math.min(steps.length - 1, i + 1));
              }}
            >
              {isLast ? "Finish" : "Next →"}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
