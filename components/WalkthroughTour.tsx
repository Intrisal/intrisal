"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
type SingleTarget = string | (() => Element | null);

type CursorAction = {
  moveTo: (selector: SingleTarget, offset?: { rx?: number; ry?: number }) => Promise<Element | null>;
  click: (selector: SingleTarget, opts?: { triggerDomClick?: boolean }) => Promise<Element | null>;
  sweepHorizontally: (selector: string, fromRatio: number, toRatio: number, durationMs?: number) => Promise<void>;
  wait: (ms: number) => Promise<void>;
  waitFor: (selector: SingleTarget, timeoutMs?: number) => Promise<Element | null>;
  frameNow: () => Promise<void>;
  hide: () => void;
  isCancelled: () => boolean;
};

type StepCopy = {
  title: string;
  body: string;
  targets: TargetResolver;
};

type WalkthroughStep = StepCopy & {
  id: string;
  chapter: string;
  /** Tours that include this step. Leave out "full" for steps only shown in a page tour. */
  scopes: WalkthroughScope[];
  /** Replaces copy or targets on the compact (900px and narrower) layout. */
  mobile?: Partial<StepCopy>;
  /** Fixed bottom controls to reveal on mobile. The card moves to the top to keep them clear. */
  chrome?: "nav" | "watch";
  padding?: number;
  cleanup?: () => void;
  run: (driver: WalkthroughDriver, cursor: CursorAction) => Promise<void>;
};

const DEMO_PEER_STOCKS = ["AAPL", "MSFT", "GOOG", "AMZN", "META", "TSLA", "COST"];
const DEMO_WATCHLIST = ["NVDA", ...DEMO_PEER_STOCKS.slice(0, 5)];
const MOBILE_QUERY = "(max-width: 900px)";
// Lazy-loaded panels and first-time market data can take a few seconds.
const LOAD_MS = 8000;

function subscribeMobile(onChange: () => void) {
  const query = window.matchMedia(MOBILE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const isMobileLayout = () => window.matchMedia(MOBILE_QUERY).matches;

const q = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));

/** First selector that matches a rendered element. */
function first(...selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    for (const el of all(selector)) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return el;
    }
  }
  return null;
}
const either = (...selectors: string[]) => () => first(...selectors);

function mobileBottomChrome() {
  if (!isMobileLayout()) return 0;
  const nav = document.querySelector<HTMLElement>("#navDock")?.getBoundingClientRect();
  const strip = document.querySelector<HTMLElement>(".layout:not(.home) .watch-dock")?.getBoundingClientRect();
  const tops = [nav, strip].filter((rect): rect is DOMRect => Boolean(rect && rect.height > 0 && rect.top < window.innerHeight));
  if (!tops.length) return 0;
  return Math.ceil(window.innerHeight - Math.min(...tops.map((rect) => rect.top))) + 8;
}

function getStageClearance(hudOnTop: boolean) {
  const isCompact = isMobileLayout();
  const topRect = q(".walkthrough-topbar")?.getBoundingClientRect();
  const hudRect = q(".walkthrough-hud")?.getBoundingClientRect();
  const chrome = mobileBottomChrome();

  if (hudOnTop) {
    const top = hudRect && hudRect.bottom > 0 ? Math.ceil(hudRect.bottom) + 10 : 236;
    return { top, bottom: Math.max(16, chrome) };
  }

  const top = topRect && topRect.height > 0 ? Math.ceil(topRect.bottom) + 10 : isCompact ? 14 : 66;
  const hudBottom = hudRect && hudRect.height > 0
    ? Math.ceil(window.innerHeight - hudRect.top) + 10
    : isCompact ? 240 : 168;
  return { top, bottom: Math.max(hudBottom, chrome) };
}

/** Lets overlays opened by the tour lay themselves out inside the visible stage. */
function publishStage(clearance: { top: number; bottom: number }) {
  const style = document.documentElement.style;
  const top = clearance.top + 6 + "px";
  const bottom = clearance.bottom + 6 + "px";
  if (style.getPropertyValue("--tour-stage-top") !== top) style.setProperty("--tour-stage-top", top);
  if (style.getPropertyValue("--tour-stage-bottom") !== bottom) style.setProperty("--tour-stage-bottom", bottom);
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

function querySingle(selector: SingleTarget): Element | null {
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
const buttonWith = (container: string, label: string) => () => findButtonByText(container, label);

function clickOnce(control: HTMLElement | null) {
  if (!control || control.dataset.tourClosing === "1") return;
  control.dataset.tourClosing = "1";
  control.click();
  window.setTimeout(() => {
    delete control.dataset.tourClosing;
  }, 0);
}

function closeExpanded(selector: string) {
  for (const control of all(`:is(${selector})[aria-expanded="true"]`)) clickOnce(control);
}

function hidePopover(selector: string) {
  for (const popover of all(selector)) {
    try {
      if (popover.matches(":popover-open")) popover.hidePopover();
    } catch { /* Popovers are unsupported or already closed. */ }
  }
}

function closeHoldingsMenus() {
  q("dialog.hold-import-dialog[open] button")?.click();
  closeExpanded(".hold-add-trigger, .hold-columns-toggle, .hold-currency-trigger, .hold-position-edit");
  clickOnce(q(".hold-plan-backdrop[data-open='true'] .sim-receipt-close"));
  q(".hold-breakdown button[aria-pressed='true']")?.click();
}

function clearChartScrub() {
  const svg = document.querySelector("svg.stock-chart");
  if (svg) {
    svg.dispatchEvent(new PointerEvent("pointerleave", { bubbles: true }));
    svg.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
  }
}

/** Leave every step with a clean stage, whether the user moved forward, back, or left the tour. */
function closeTourOverlays() {
  for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog.fundamental-dialog[open], dialog.cmp[open]")) {
    if (!dialog.matches(":modal")) dialog.close();
  }
  closeExpanded(".signal-history-toggle, .company-description-toggle, .signal-history-filter-button, .advanced-metric-toggle, #profileBtn, .sim-entry-toggle, .sim-preset-save");
  q(".watchlist-digest-overlay:not(.is-closing) .watchlist-digest-back")?.click();
  q(".alert-modal-backdrop:not(.is-closing) .sim-receipt-close")?.click();
  hidePopover(".sim-add-options, #watch-choices");
  closeHoldingsMenus();
  clearChartScrub();
}

function setNavLabelsForced(forced: boolean) {
  document.documentElement.toggleAttribute("data-walkthrough-show-nav", forced);
}

function tourScrollTop() {
  return Math.max(window.scrollY, document.documentElement.scrollTop, document.body.scrollTop);
}

function scrollTourTo(top: number, behavior: ScrollBehavior = "smooth") {
  const next = Math.max(0, top);
  window.scrollTo({ top: next, behavior });
  document.documentElement.scrollTo({ top: next, behavior });
  document.body.scrollTo({ top: next, behavior });
}

/** Resolves once the page stops moving, so the pointer lands on the target. */
async function waitForScroll() {
  const start = performance.now();
  let last = tourScrollTop();
  let still = 0;
  while (performance.now() - start < 1100 && still < 3) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 60));
    const now = tourScrollTop();
    still = Math.abs(now - last) < 1 && performance.now() - start > 120 ? still + 1 : 0;
    last = now;
  }
}

/** Scroll the table sideways only, leaving the page's vertical position alone. */
function scrollTableTo(left: number | "end" | Element | null, behavior: ScrollBehavior = "smooth") {
  const wrap = q(".watch-table-wrap");
  if (!wrap || left === null || wrap.scrollWidth <= wrap.clientWidth + 8) return;
  let target = left === "end" ? wrap.scrollWidth : typeof left === "number" ? left : 0;
  if (typeof left === "object") {
    const box = wrap.getBoundingClientRect();
    const cell = left.getBoundingClientRect();
    target = wrap.scrollLeft + (cell.left - box.left) - (box.width - cell.width) / 2;
  }
  wrap.scrollTo({ left: Math.max(0, target), behavior });
}

function scrollInside(container: string, to: "end" | "start") {
  const el = q(container);
  if (el && el.scrollHeight > el.clientHeight + 8) {
    el.scrollTo({ top: to === "end" ? el.scrollHeight : 0, behavior: "smooth" });
  }
}

/** Animate to a control, then open it unless it is already open. */
async function expand(cursor: CursorAction, selector: string, menu: string, timeoutMs = LOAD_MS) {
  const control = await cursor.waitFor(selector, timeoutMs);
  if (!control || control.getBoundingClientRect().width === 0 || cursor.isCancelled()) return null;
  if (control.getAttribute("aria-expanded") !== "true") await cursor.click(() => control.isConnected ? control : q(selector));
  const opened = await cursor.waitFor(menu, 1200);
  await cursor.frameNow();
  return opened;
}

async function point(cursor: CursorAction, selector: SingleTarget, offset?: { rx?: number; ry?: number }) {
  if (await cursor.waitFor(selector, LOAD_MS)) {
    await cursor.frameNow();
    await cursor.moveTo(selector, offset);
  }
}

async function openAnalysisTab(driver: WalkthroughDriver, cursor: CursorAction, from: StockView, to: StockView, label: string) {
  driver.openStock("NVDA", from);
  const tab = buttonWith(".stock-analysis-switch", label);
  await cursor.waitFor(tab, LOAD_MS);
  await cursor.click(tab, { triggerDomClick: false });
  driver.selectAnalysis(to);
}

function stopWatchEditing() {
  const edit = q("button.watch-table-edit");
  if (edit?.textContent?.trim() === "Done") clickOnce(edit);
}

async function showResearchStocks(driver: WalkthroughDriver, cursor: CursorAction) {
  driver.goSection("strong-buys");
  await cursor.waitFor("article.strong-buys-panel", LOAD_MS);
  q(".strong-buys-head > .manager-link")?.click();
  return cursor.waitFor("button.signal-history-filter-button", LOAD_MS);
}

async function showLearnGallery(driver: WalkthroughDriver, cursor: CursorAction) {
  driver.goSection("learn");
  await cursor.waitFor(either(".learn-gallery", ".learn-reader"), LOAD_MS);
  const back = q(".learn-reader button");
  if (back && /all lessons/i.test(back.textContent ?? "")) back.click();
  return cursor.waitFor(".learn-gallery", 2000);
}

async function showLearnLesson(driver: WalkthroughDriver, cursor: CursorAction, animate = false) {
  driver.goSection("learn");
  await cursor.waitFor(either(".learn-gallery", ".learn-reader"), LOAD_MS);
  if (!q(".learn-reader")) {
    if (animate) {
      q('.learn-gallery > header > button[aria-pressed="false"]')?.click();
      await cursor.wait(200);
      await cursor.click('.learn-gallery button[id^="learn-tile-"]');
    } else {
      q("#learn-start")?.click();
    }
  }
  const reader = await cursor.waitFor(".learn-reader", 2000);
  // Opening a lesson resets the page scroll.
  await cursor.wait(150);
  return reader;
}

async function showHoldings(driver: WalkthroughDriver, cursor: CursorAction) {
  driver.openMyStocks("holdings");
  return cursor.waitFor("article.holdings-panel .hold-overview", 12000);
}

const demoSim = (extra: Partial<SimState> = {}): SimState => ({
  capital: 10_000,
  holdings: [{ ticker: "NVDA", amount: 5_000 }, { ticker: "MSFT", amount: 5_000 }],
  range: "5Y",
  ...extra,
});

async function showSim(driver: WalkthroughDriver, cursor: CursorAction, extra?: Partial<SimState>) {
  driver.goSection("simulation");
  driver.setSim(demoSim(extra));
  return cursor.waitFor("#simCapital", LOAD_MS);
}

const holdingsImport = buttonWith("article.holdings-panel", "Import holdings");
const homeStocks = () => [...DEMO_PEER_STOCKS, "AVGO"];
const advancedToggle = ".advanced-kpi-title .advanced-metric-toggle";
const advancedPicker = '.advanced-kpi-picker[data-open="true"]';
const valuationPanel = '.stock-analysis-panels[data-analysis="valuation"]';
const evChart = `${valuationPanel} article.valuation-history:nth-of-type(1)`;
const peChart = `${valuationPanel} article.valuation-history:nth-of-type(2)`;
const fundamentalPanel = '.stock-analysis-panels[data-analysis="fundamental"]';
const fundamentalCard = ".fundamental-grid > article.fundamental-card:has(.fundamental-chart-action)";
const chartOptionsToggle = ".chart-options-toggle";
const chartOptionsMenu = '.chart-options-menu[data-open="true"]';
const totalReturn = '.chart-option[data-option="total-return"]';
const earningsToggle = '.chart-option[data-option="earnings"]';
const researchFilters = "#signalHistoryFilters:not([hidden])";
const planModal = ".hold-plan-backdrop[data-open='true'] .hold-plan-modal";
const learnJourney = ".learn-gallery > header > div:has(#learn-start)";
const learnDecks = ".learn-gallery div:has(> button[data-earned])";
const learnQuiz = '.learn-reader section[aria-label="Quick check"]';
const nvdaSlider = 'input.sim-holding-slider[aria-label="NVDA allocation percent"]';

// Keep this tour to the essentials. When a feature or layout changes, update its full step and check the quick tour's copy and spotlights.
// OnboardingModal states how many steps this tour has.
function buildQuickSteps(showLearn: boolean): WalkthroughStep[] {
  const sections = showLearn ? "Holdings, Watchlist, Research, Simulation, and Learn" : "Holdings, Watchlist, Research, and Simulation";
  const stops: (Omit<WalkthroughStep, "scopes" | "run"> & {
    show: (driver: WalkthroughDriver) => void;
    ready: string;
  })[] = [
    {
      id: "quick-search",
      chapter: "Home",
      title: "Find a stock or ETF",
        body: "Search by name or ticker to open its chart and research. Select Add + on a result to save it, or use the coin in the Home search bar to explore ideas for a new deposit.",
      targets: ".search-bar",
      ready: ".search-bar",
      show: (driver) => driver.goHome(),
    },
    {
      id: "quick-signal",
      chapter: "Graph Analysis",
      title: "Read the signal, risk, and trend",
      body: "Signals are rule-based research labels. Signal Guide shows what goes into them. Check Risk Outlook, market trend, and momentum alongside the signal.",
      targets: "aside.stock-snapshot",
      ready: "aside.stock-snapshot",
      show: (driver) => driver.openStock("NVDA", "graph"),
    },
    {
      id: "quick-research",
      chapter: "Stock Research",
      title: "Research, compare, and set alerts",
      body: "Open Valuation, Fundamental, or Advanced for deeper research. Use Compare to view two tickers side by side and the alert bell to hear when a signal changes.",
      targets: ".stock-analysis-switch, .stock-analysis-right-controls",
      ready: ".stock-analysis-switch",
      show: (driver) => driver.openStock("NVDA", "graph"),
    },
    {
      id: "quick-my-stocks",
      chapter: "Holdings and Watchlist",
      title: "Track your holdings and watchlists",
      body: "Holdings tracks value, gain, and targets. Import a screenshot or CSV and review every row before saving. Watchlist keeps one or more lists of stocks you follow.",
      targets: either(".hold-overview", ".hold-entry"),
      mobile: { targets: ".hold-summary" },
      ready: ".hold-overview",
      show: (driver) => {
        driver.setWatchlist([...DEMO_WATCHLIST]);
        driver.openMyStocks("holdings");
      },
    },
    {
      id: "quick-simulation",
      chapter: "Simulation",
      title: "See how a portfolio would have performed",
      body: "Choose capital, holdings, and a date range. Compare the result with an ETF benchmark, or test what following Intrisal signals would have done.",
      targets: ".sim-stage",
      mobile: { targets: ".sim-main" },
      ready: ".sim-main",
      show: (driver) => {
        driver.setSim(demoSim({ benchmark: "SPY" }));
        driver.goSection("simulation");
      },
    },
    {
      id: "quick-navigation",
      chapter: "Navigation",
      title: "Find your way and get help",
      body: `Use the navigation bar for ${sections}. The ? in the top right replays a tour of the page you’re on.`,
      targets: "#navDock",
      chrome: "nav",
      ready: "#navDock",
      show: (driver) => {
        driver.goHome();
        setNavLabelsForced(true);
      },
    },
  ];

  return stops.map(({ show, ready, ...step }) => ({
    ...step,
    scopes: ["quick"],
    run: async (driver, cursor) => {
      show(driver);
      await cursor.waitFor(ready, 10000);
    },
  }));
}

function buildSteps(showLearn: boolean): WalkthroughStep[] {
  const digestOverlay = ".watchlist-digest-overlay:not(.is-closing) .watchlist-digest-panel";
  const researchHead = ".strong-buys-head";
  return [
    {
      id: "home-search",
      chapter: "Home",
      scopes: ["full", "home"],
      title: "Search for any stock or ETF",
      body: "Type a name or ticker to look up its price, signal, and research. Select the empty search bar to see your recent searches.",
      targets: ".search-bar",
      run: async (driver, cursor) => {
        driver.setSearch("", false);
        driver.setWatchlist([]);
        driver.goHome();
        await point(cursor, ".search-bar", { rx: 0.42 });
      },
    },
    {
      id: "home-watchlist-recents",
      chapter: "Home",
      scopes: ["full", "home"],
      title: "Quick access to stocks you watch",
      body: "Start your watchlist below search. Up to eight of the watched stocks you visited most recently stay here for one-click access.",
      mobile: {
        body: "Start your watchlist below search. The watched stocks you visited most recently stay here so you can open them quickly.",
      },
      targets: either(".watch-strip", ".watch-create", ".watch-dock"),
      padding: 14,
      run: async (driver, cursor) => {
        driver.setSearch("", false);
        driver.goHome();
        driver.setWatchlist([]);
        const createBtn = await cursor.waitFor(".watch-create", 2500);
        if (createBtn) {
          await cursor.frameNow();
          await cursor.moveTo(".watch-create");
          await cursor.wait(600);
        }
        if (cursor.isCancelled()) return;
        driver.setWatchlist(homeStocks());
        await cursor.waitFor("#watchRow .watch-chip", 2000);
        await cursor.frameNow();
        await cursor.moveTo("#watchRow");
      },
    },
    {
      id: "home-weekly-digest",
      chapter: "Home",
      scopes: ["full", "home"],
      title: "Catch up with the Weekly Digest",
      body: "See which watchlist signals changed this week and why. Watchlist signal emails arrive on days a watched stock’s signal changes. Manage them in Profile → Settings → Notifications.",
      targets: either(digestOverlay, ".watchlist-digest-launch"),
      run: async (driver, cursor) => {
        driver.setSearch("", false);
        driver.goHome();
        driver.setWatchlist(homeStocks());
        if (await expand(cursor, ".watchlist-digest-launch", digestOverlay)) cursor.hide();
      },
    },
    {
      id: "home-invest",
      chapter: "Home",
      scopes: ["full", "home"],
      title: "Explore ideas for a new deposit",
      body: "Select the coin in the search bar, enter an amount, and pick a risk level from Steady to Aggressive, based on business strength and price risk. Choose stock ideas or investor portfolios, then review buys you can record in Holdings.",
      targets: ".home-invest-start",
      run: async (driver, cursor) => {
        driver.setSearch("", false);
        driver.goHome();
        driver.setWatchlist(homeStocks());
        await point(cursor, ".home-invest-start");
      },
    },
    {
      id: "home-search-demo",
      chapter: "Home",
      scopes: ["full", "home"],
      title: "Open or save a result from search",
      body: "Matching results appear as you type. Select one to open its research page, or select Add + to put it straight on your watchlist.",
      targets: () => [q(".search-bar"), q(".search-wrap .results.open")],
      run: async (driver, cursor) => {
        driver.goHome();
        driver.setWatchlist([...DEMO_PEER_STOCKS]);
        driver.setSearch("", false);
        await cursor.waitFor("#searchInput", 2500);
        await cursor.click("#searchInput", { triggerDomClick: false });
        const word = "NVIDIA";
        for (let i = 2; i <= word.length; i++) {
          if (cursor.isCancelled()) return;
          driver.setSearch(word.slice(0, i), true);
          await cursor.wait(155);
        }
        const nvdaResult = () => all("#results .result-main")
          .find((row) => row.querySelector(".tk")?.textContent?.trim() === "NVDA") ?? q("#results .result-main");
        await cursor.waitFor(nvdaResult, 4000);
        await cursor.frameNow();
        await cursor.moveTo(nvdaResult, { rx: 0.38 });
      },
    },
    {
      id: "stock-company-description",
      chapter: "Stock Page",
      scopes: ["full", "stock"],
      title: "Quick company summary from SEC filings",
      body: "Select the i button beside the company name for a plain-English summary generated from SEC filings. Summaries aren’t prepared or endorsed by the SEC, so check the original filings.",
      targets: () => [q(".stock-overview"), q('.company-description-popover[data-open="true"]')],
      run: async (driver, cursor) => {
        driver.setSearch("", false);
        driver.setWatchlist([...DEMO_PEER_STOCKS]);
        driver.openStock("NVDA", "graph");
        if (await expand(cursor, ".stock-overview .company-description-toggle", '.company-description-popover[data-open="true"]')) {
          await cursor.waitFor(".company-description-popover p:not(.company-description-status)", 2500);
        }
      },
    },
    {
      id: "stock-add-watchlist",
      chapter: "Stock Page",
      scopes: ["full", "stock"],
      title: "Save any ticker to your watchlist",
      body: "Select Add to Watchlist to follow this ticker across Intrisal. If you hold it, an Owned badge near the tabs shows its weight in your portfolio and opens Holdings.",
      targets: ".stock-overview",
      run: async (driver, cursor) => {
        driver.setSearch("", false);
        driver.setWatchlist([...DEMO_PEER_STOCKS]);
        driver.openStock("NVDA", "graph");
        await point(cursor, ".stock-overview .stock-watchlist-button");
        if (cursor.isCancelled()) return;
        await cursor.click(".stock-overview .stock-watchlist-button", { triggerDomClick: false });
        driver.setWatchlist((prev) => ["NVDA", ...prev.filter((tk) => tk !== "NVDA")]);
      },
    },
    {
      id: "graph-signal-guide",
      chapter: "Graph Analysis",
      scopes: ["full", "stock"],
      title: "See what goes into a signal",
      body: "Signals are rule-based research labels. Open Signal Guide to see which inputs shaped this rating, such as moving averages, valuation, return on capital, revenue growth, and risk.",
      targets: either("dialog.signal-explanation[open]", "aside.stock-snapshot dl > div:nth-child(1)"),
      run: async (driver, cursor) => {
        driver.setSearch("", false);
        driver.setWatchlist((prev) => (prev.includes("NVDA") ? prev : ["NVDA", ...DEMO_PEER_STOCKS]));
        driver.openStock("NVDA", "graph");
        await cursor.waitFor("aside.stock-snapshot .stock-signal-row.is-ready", LOAD_MS);
        await cursor.click(".signal-explanation-trigger");
        if (await cursor.waitFor("dialog.signal-explanation[open]", 1200)) cursor.hide();
      },
    },
    {
      id: "graph-signal-history",
      chapter: "Graph Analysis",
      scopes: ["full", "stock"],
      title: "Review signal history",
      body: "Open the history beside the current signal to see when the rating changed, based on the data available at the time.",
      targets: () => [
        q("aside.stock-snapshot dl > div:nth-child(1)"),
        q("aside.stock-snapshot .stock-signal-row .signal-history-menu"),
      ],
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        await expand(cursor, "aside.stock-snapshot .stock-signal-row .signal-history-toggle", "aside.stock-snapshot .stock-signal-row .signal-history-menu");
        await cursor.waitFor("aside.stock-snapshot .stock-signal-row .signal-history-menu li", 3000);
      },
    },
    {
      id: "graph-risk-outlook",
      chapter: "Graph Analysis",
      scopes: ["full", "stock"],
      title: "Check the Risk Outlook",
      body: "See business model risk, cyclicality, market sensitivity (beta), and the evidence behind them. High business risk can trigger a Sell. High cyclicality near a peak or downturn can cap a Strong Buy at Buy.",
      targets: either("dialog.stock-context[open]", ".stock-risk-outlook", "aside.stock-snapshot"),
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        const trigger = ".stock-risk-outlook .signal-history-toggle";
        const found = await cursor.waitFor(trigger, LOAD_MS);
        if (!found) {
          await cursor.moveTo(".stock-risk-outlook");
          return;
        }
        if (!(await cursor.click(trigger, { triggerDomClick: false }))) return;
        // Show the panel without making the walkthrough controls inert.
        const dialog = q<HTMLDialogElement>("dialog.stock-context");
        if (dialog && !dialog.open) {
          dialog.show();
        }
        cursor.hide();
      },
    },
    {
      id: "graph-momentum",
      chapter: "Graph Analysis",
      scopes: ["full", "stock"],
      title: "Gauge momentum with RSI",
      body: "Momentum rates recent price moves using the 14-day RSI. Above 70 is Overbought, below 30 is Oversold, and anything between is Balanced. Select the icon to see the RSI value.",
      targets: either(".stock-momentum", "aside.stock-snapshot"),
      padding: 16,
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        const toggle = ".stock-momentum .signal-history-toggle";
        await point(cursor, toggle);
        if (q(toggle)?.getAttribute("aria-expanded") === "false") await cursor.click(toggle);
      },
    },
    {
      id: "graph-trend-and-stats",
      chapter: "Graph Analysis",
      scopes: ["stock"],
      title: "Market trend, dividends & key stats",
      body: "Market trend is bullish or bearish depending on the 50-day and 200-day averages, with a history of past flips. Also check market cap, dividend yield and payout history, the 52-week range, and the gain needed to reach the all-time high.",
      targets: () => {
        const rows = all(".stock-market-trend, .stock-market-trend ~ div");
        return rows.length ? rows : [q("aside.stock-snapshot")];
      },
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        await point(cursor, ".stock-market-trend .signal-history-toggle");
        await cursor.wait(600);
        await cursor.moveTo(".stock-range-heading", { rx: 0.5, ry: 1.6 });
      },
    },
    {
      id: "graph-hover",
      chapter: "Graph Analysis",
      scopes: ["full", "stock"],
      title: "Hover to inspect historical prices",
      body: "The chart is green above its starting baseline and red below. Hover to see the price, return, and signal on any date, along with the trend, momentum, and estimated market cap. Drag to measure the return between two dates.",
      mobile: {
        title: "Inspect historical prices",
        body: "The chart is green above its starting baseline and red below. Touch and move across it to see the price, return, and signal on any date. Trend, momentum, and estimated market cap update too.",
      },
      targets: () => [q(".stock-chart-panel"), q(".stock-chart-tip")],
      padding: 10,
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        const chart = await cursor.waitFor("svg.stock-chart", LOAD_MS);
        await cursor.frameNow();
        if (chart) {
          await cursor.wait(280);
          await cursor.sweepHorizontally("svg.stock-chart", 0.2, 0.72, 1900);
        }
      },
    },
    {
      id: "graph-chart-options",
      chapter: "Graph Analysis",
      scopes: ["full", "stock"],
      title: "Add dividends and earnings to the chart",
      body: "Open Chart options to change what the chart shows. Total Return shows how $100 would have grown with dividends reinvested. Earnings marks report dates on ranges up to 1Y. Select a 50-day or 200-day average in the legend to hide or show it.",
      targets: ".stock-chart-panel",
      padding: 10,
      cleanup: () => {
        for (const selector of [totalReturn, earningsToggle]) {
          const toggle = q<HTMLButtonElement>(selector);
          if (toggle?.dataset.tourEnabled) {
            delete toggle.dataset.tourEnabled;
            if (toggle.getAttribute("aria-checked") === "true") toggle.click();
          }
        }
        q(chartOptionsToggle + '[aria-expanded="true"]')?.click();
      },
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        if (!(await expand(cursor, chartOptionsToggle, chartOptionsMenu))) return;
        for (const selector of [totalReturn, earningsToggle + ":not(:disabled)"]) {
          const toggle = await cursor.waitFor(selector, 1800);
          if (toggle instanceof HTMLElement && toggle.getAttribute("aria-checked") === "false") {
            toggle.dataset.tourEnabled = "true";
            await cursor.click(selector);
            await cursor.wait(400);
          }
        }
        cursor.hide();
      },
    },
    {
      id: "graph-timeframes",
      chapter: "Graph Analysis",
      scopes: ["full", "stock"],
      title: "Switch timeframes from 1M to 10Y",
      body: "Choose 1M, 3M, 6M, YTD, 1Y, 5Y, or 10Y to move between recent price action and longer history. Stocks with less than 10 years of history show MAX.",
      targets: ".stock-chart-panel",
      cleanup: () => {
        const oneYear = findButtonByText(".stock-chart-menu .stock-ranges", "1Y");
        if (oneYear?.getAttribute("aria-pressed") === "false") oneYear.click();
      },
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        const ranges = ".stock-chart-menu .stock-ranges";
        if (!(await cursor.waitFor(ranges, LOAD_MS))) return;
        const longest = () => findButtonByText(ranges, "10Y") ?? findButtonByText(ranges, "MAX");
        for (const option of [buttonWith(ranges, "1M"), longest, buttonWith(ranges, "1Y")]) {
          if (cursor.isCancelled()) return;
          if (option()) {
            await cursor.click(option);
            await cursor.wait(450);
          }
        }
      },
    },
    {
      id: "graph-compare",
      chapter: "Graph Analysis",
      scopes: ["full", "stock"],
      title: "Compare two tickers side by side",
      body: "Compare starts with the current ticker. Search for a second one to compare returns, signals, valuation, fundamentals, and advanced metrics. An ETF can be compared with another ETF.",
      targets: ".compare-launch",
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        await point(cursor, ".compare-launch");
      },
    },
    {
      id: "graph-signal-alert",
      chapter: "Graph Analysis",
      scopes: ["full", "stock"],
      title: "Get alerted when a signal changes",
      body: "Use the alert bell beside Compare and choose the signals you care about. Alerts appear in the notifications bell at the top, and you can also manage them from Watchlist.",
      targets: either(".alert-modal-backdrop:not(.is-closing) .alert-modal", ".stock-alert-button", ".stock-analysis-right-controls"),
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        if (!(await cursor.waitFor(".stock-alert-button", 4000))) return;
        await cursor.click(".stock-alert-button");
        if (await cursor.waitFor(".alert-modal", 1200)) {
          cursor.hide();
          // Pick a signal so the dialog offers to save.
          const choice = q('.alert-signal-pill:not([aria-pressed="true"])');
          if (!q('.alert-signal-pill[aria-pressed="true"]')) (all(".alert-signal-pill")[1] ?? choice)?.click();
          await cursor.wait(200);
        }
      },
    },
    {
      id: "graph-sec-filings",
      chapter: "Graph Analysis",
      scopes: ["full", "stock"],
      title: "Recent SEC filings & summaries",
      body: "Filter recent EDGAR filings by earnings, insider trades, company updates, proxy statements, or ownership. Each one links to SEC.gov. Earnings and insider filings include generated summaries, which may omit material context.",
      targets: either("section.edgar-feed", ".stock-analysis-pane"),
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "graph");
        await cursor.waitFor("section.edgar-feed", LOAD_MS);
        await cursor.frameNow();
        await cursor.wait(350);
        const earnings = buttonWith(".edgar-feed-filters", "Earnings");
        if (earnings()) await cursor.click(earnings);
      },
    },
    {
      id: "valuation-overall",
      chapter: "Valuation",
      scopes: ["full", "stock"],
      title: "Overall valuation verdict",
      body: "This combines EV/NOPAT and Adjusted TTM P/E against their 5-year medians into Undervalued, Fair Value, or Overvalued. Mixed means the two measures disagree.",
      targets: either(".valuation-overall", valuationPanel, ".stock-analysis-switch"),
      padding: 14,
      run: async (driver, cursor) => {
        await openAnalysisTab(driver, cursor, "graph", "valuation", "Valuation");
        await point(cursor, ".valuation-overall", { rx: 0.4 });
      },
    },
    {
      id: "valuation-ev-nopat",
      chapter: "Valuation",
      scopes: ["full", "stock"],
      title: "EV/NOPAT: core business value",
      body: "EV/NOPAT compares a company’s total value, including debt and cash, with its after-tax operating profit. Switch Median between 5Y and 10Y to choose which history today’s multiple is measured against.",
      targets: either(evChart, valuationPanel),
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "valuation");
        await cursor.waitFor(evChart, LOAD_MS);
        await cursor.frameNow();
        const tenYear = evChart + ' .valuation-median-control button:last-child:not(:disabled)';
        if (await cursor.waitFor(evChart + " .valuation-median-control", 5000)) {
          if (q(tenYear)) await cursor.click(tenYear);
          else await cursor.moveTo(evChart + " .valuation-median-control");
        }
      },
    },
    {
      id: "valuation-adj-pe",
      chapter: "Valuation",
      scopes: ["stock"],
      title: "Adjusted TTM P/E: earnings multiple",
      body: "Adjusted TTM P/E shows what you pay for $1 of the past year’s earnings after removing selected one-off items, such as impairments, compared with the stock’s own history.",
      targets: either(peChart, valuationPanel),
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "valuation");
        await cursor.waitFor(peChart, LOAD_MS);
        await cursor.frameNow();
        if (await cursor.waitFor(peChart + " .valuation-plot", 5000)) {
          await cursor.sweepHorizontally(peChart + " .valuation-plot", 0.3, 0.7, 1500);
        }
      },
    },
    {
      id: "fundamental-expand",
      chapter: "Fundamental",
      scopes: ["full", "stock"],
      title: "Explore business results over time",
      body: "Follow revenue, earnings, cash flow, margins, and more. Change a chart’s period, drag across bars to compare two periods, or expand any chart for a larger view.",
      targets: either(fundamentalCard, ".fundamental-grid > .fundamental-card", fundamentalPanel, ".stock-analysis-switch"),
      run: async (driver, cursor) => {
        await openAnalysisTab(driver, cursor, "valuation", "fundamental", "Fundamental");
        await point(cursor, fundamentalCard + " .fundamental-chart-action");
      },
    },
    {
      id: "fundamental-period",
      chapter: "Fundamental",
      scopes: ["stock"],
      title: "Switch between TTM and Quarterly",
      body: "TTM rolls up the trailing twelve months to smooth out seasonal swings. Quarterly shows each reported quarter. Companies that report in another currency also get a switch to USD.",
      targets: () => {
        const toggle = q(".fundamental-period-toggle");
        return toggle ? [toggle, q(fundamentalCard)] : [q(".stock-analysis-switch")];
      },
      mobile: { targets: either(".fundamental-period-toggle", ".stock-analysis-switch") },
      cleanup: () => q('.fundamental-period-toggle button:first-child[aria-pressed="false"]')?.click(),
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "fundamental");
        const quarterly = ".fundamental-period-toggle button:last-child";
        if (await cursor.waitFor(quarterly, LOAD_MS)) {
          await cursor.wait(300);
          await cursor.click(quarterly);
        }
      },
    },
    {
      id: "advanced-kpis",
      chapter: "Advanced",
      scopes: ["full", "stock"],
      title: "Chart company metrics and segments",
      body: "Select up to four compatible KPIs or revenue segments. View them as bars or lines, drag across the chart to compare reports, and check report history. Available metrics vary by company.",
      targets: either(advancedPicker, ".advanced-kpis", ".stock-analysis-switch"),
      run: async (driver, cursor) => {
        driver.openStock("NVDA", "advanced");
        if (!(await expand(cursor, advancedToggle, advancedPicker, 12000))) return;
        const next = advancedPicker + ' .advanced-options button[aria-pressed="false"]:not(:disabled)';
        if (q(next)) await cursor.click(next);
        await cursor.wait(500);
        await cursor.click(buttonWith(advancedPicker + " .kpi-actions", "Done"));
        cursor.hide();
        await cursor.frameNow();
      },
    },
    {
      id: "advanced-etf",
      chapter: "ETF Research",
      scopes: ["stock"],
      title: "See what an ETF holds",
      body: "An ETF’s Advanced tab shows its top holdings, concentration, and exposure by sector, geography, market cap, and factors when data is available. Its Graph Analysis tab shows assets and the expense ratio.",
      targets: either(".etf-advanced > section:has(.fund-switch)", ".etf-advanced", ".stock-analysis-switch"),
      run: async (driver, cursor) => {
        driver.openStock("SPMO", "advanced");
        if (!(await cursor.waitFor(".etf-advanced .fund-switch", 10000))) return;
        await cursor.frameNow();
        await cursor.wait(700);
        await cursor.click(buttonWith(".fund-switch", "Market cap"));
      },
    },
    {
      id: "profile-appearance",
      chapter: "Profile",
      scopes: ["full", "home"],
      title: "Appearance, billing, and referrals",
      body: "Open Profile → Settings to manage your plan, appearance and watchlist emails. Choose Referrals to share your link.",
      targets: either("#profileMenu.open", "#profileBtn"),
      run: async (driver, cursor) => {
        driver.goHome();
        if (await expand(cursor, "#profileBtn", "#profileMenu.open")) {
          await cursor.moveTo("#profileMenu.open .profile-appearance", { ry: 0.7 });
        }
      },
    },
    {
      id: "home-notifications",
      chapter: "Home",
      scopes: ["home"],
      title: "Check notifications and alerts",
      body: "The bell shows alerts that have triggered. Open My alerts inside it to review or change the signal alerts you’ve set.",
      targets: either("#notifBtn", "#helpBtn"),
      run: async (driver, cursor) => {
        driver.goHome();
        await point(cursor, either("#notifBtn", "#helpBtn"));
      },
    },
    {
      id: "home-return-and-nav",
      chapter: "Navigation",
      scopes: ["full", "home"],
      title: "Switch sections from the navigation bar",
      body: `Use the navigation bar to open Holdings, Watchlist, Research, ${showLearn ? "Simulation, or Learn" : "or Simulation"}.`,
      targets: () => [q("#navDock"), ...all("#navList .nav-label")],
      chrome: "nav",
      padding: 14,
      run: async (driver, cursor) => {
        driver.setWatchlist((prev) => ["NVDA", ...prev.filter((tk) => tk !== "NVDA" && DEMO_PEER_STOCKS.includes(tk))]);
        driver.goHome();
        setNavLabelsForced(true);
        await cursor.waitFor("#navDock", 2000);
        await cursor.frameNow();
        for (const sec of ["holdings", "watchlist", "strong-buys", "simulation", "learn"] as const) {
          if (sec === "learn" && !showLearn) continue;
          if (cursor.isCancelled()) return;
          await cursor.moveTo(`#navList a[data-section="${sec}"]`);
          await cursor.wait(250);
        }
      },
    },
    {
      id: "research-overview",
      chapter: "Research",
      scopes: ["full", "strong-buys"],
      title: "Scan the market in Research",
      body: "Compare stocks by signal, Risk Outlook, valuation, adjusted P/E, revenue growth, and market cap. Select a row to open the stock, or select + to add it to your watchlist.",
      mobile: {
        body: "Scan stocks by signal, risk, valuation, growth, and more. Tap a row to open the stock, or tap + to add it to your watchlist.",
      },
      targets: either(".strong-buys-list", ".strong-buys-empty", "article.strong-buys-panel"),
      run: async (driver, cursor) => {
        driver.setSearch("", false);
        driver.setWatchlist([]);
        await showResearchStocks(driver, cursor);
        await cursor.waitFor(".strong-buys-list-item", 12000);
        await cursor.frameNow();
        const add = ".strong-buys-list-item > .strong-buys-watch:not(:disabled)";
        if (q(add)) {
          await cursor.click(add);
          cursor.hide();
        }
      },
    },
    {
      id: "home-strong-buys",
      chapter: "Research",
      scopes: ["full", "strong-buys"],
      title: "Filter stocks to match your criteria",
      body: "Filter by signal, Risk Outlook, sector, and industry. Require minimum revenue growth for 1 to 10 years, and choose whether to include stocks with a caution flag.",
      targets: either(researchFilters, ".signal-history-filter-button"),
      run: async (driver, cursor) => {
        await showResearchStocks(driver, cursor);
        if (!(await expand(cursor, ".signal-history-filter-button", researchFilters))) return;
        cursor.hide();
        await cursor.wait(1400);
        scrollInside(".signal-history-filter-body", "end");
      },
    },
    {
      id: "research-sort",
      chapter: "Research",
      scopes: ["strong-buys"],
      title: "Sort the results",
      body: "Rank matches by market cap, how undervalued they are, or revenue growth. Use the button under the list to load more stocks.",
      targets: () => [first(".research-sort", researchHead), ...all(".strong-buys-list-item").slice(0, 2)],
      run: async (driver, cursor) => {
        await showResearchStocks(driver, cursor);
        await cursor.click(buttonWith(".research-sort", "Undervalued"));
        await cursor.wait(700);
        await cursor.click(buttonWith(".research-sort", "Revenue growth"));
        await cursor.wait(500);
        cursor.hide();
      },
    },
    {
      id: "research-portfolios",
      chapter: "Research",
      scopes: ["full", "strong-buys"],
      title: "Explore Investor Portfolios",
      body: "See what well-known investors reported in quarterly 13F filings. Open a portfolio for its full list of positions. View all portfolios lets you search by manager or by a stock they hold.",
      targets: either("section.manager-directory", "article.strong-buys-panel"),
      run: async (driver, cursor) => {
        driver.goSection("strong-buys");
        await cursor.waitFor("section.manager-directory", LOAD_MS);
        // Wait for the stock list so it doesn't push this section down mid-step.
        if (!q('.manager-directory[data-expanded="true"]')) await cursor.waitFor(".strong-buys-list-item, .strong-buys-empty:not([role='status'])", 8000);
        await cursor.frameNow();
        if (await cursor.waitFor(".manager-card", 8000)) await cursor.moveTo(".manager-card", { ry: 0.12 });
      },
    },
    {
      id: "learn-resources",
      chapter: "Learn",
      scopes: ["full", "learn"],
      title: "Browse four decks in Learn",
      body: "Lessons are grouped into Investing 101, Company Fundamentals, Valuation, and Reading the Graph. Select a deck to filter, and finish one to earn its badge.",
      targets: either(learnDecks, ".learn-gallery", "#panels"),
      run: async (driver, cursor) => {
        await showLearnGallery(driver, cursor);
        q('.learn-gallery > header > button[aria-pressed="false"]')?.click();
        await cursor.frameNow();
        await cursor.click(".learn-gallery button[data-earned]:nth-child(2)");
      },
    },
    {
      id: "learn-progress",
      chapter: "Learn",
      scopes: ["learn"],
      title: "Track your progress",
      body: "Pick up your next lesson here and follow your XP, streak, and daily goal of three lessons. Change Investing Style at the top adjusts which lesson is suggested first.",
      targets: either(learnJourney, ".learn-gallery"),
      run: async (driver, cursor) => {
        await showLearnGallery(driver, cursor);
        await cursor.wait(150);
        await point(cursor, "#learn-start");
      },
    },
    {
      id: "learn-visual-demo",
      chapter: "Learn",
      scopes: ["full", "learn"],
      title: "Visual demos & plain-English guides",
      body: "Each lesson pairs an animated example with a plain-English explanation and why it matters. Open Examples and key terms for an analogy, a worked example, and definitions.",
      targets: () => {
        const figure = q(".learn-reader figure");
        return figure ? [figure.previousElementSibling, figure] : [first(".learn-reader article", ".learn-gallery")];
      },
      run: async (driver, cursor) => {
        await showLearnLesson(driver, cursor, true);
        await cursor.frameNow();
        await cursor.moveTo(either(".learn-reader figure", ".learn-reader article"), { ry: 0.6 });
      },
    },
    {
      id: "learn-quiz",
      chapter: "Learn",
      scopes: ["learn"],
      title: "Earn XP with a quick check",
      body: "Answer the question at the end of a lesson to earn 10 XP the first time. If you miss it, the explanation helps you try again, and the lesson waits in Review until you get it right.",
      targets: either(learnQuiz, ".learn-reader", ".learn-gallery"),
      run: async (driver, cursor) => {
        await showLearnLesson(driver, cursor);
        await cursor.frameNow();
        const answer = `${learnQuiz} [data-tour-answer]:not(:disabled)`;
        if (q(answer)) {
          await cursor.wait(500);
          await cursor.click(answer);
          cursor.hide();
          await cursor.frameNow();
        }
      },
    },
    {
      id: "sim-add-watchlist",
      chapter: "Simulation",
      scopes: ["full", "simulation"],
      title: "Load a watchlist or your holdings",
      body: "Simulation shows how a portfolio would have performed. Open Add and choose Add Watchlist, or Add Holdings to bring in your saved target weights.",
      targets: either(".sim-add-options:popover-open", ".sim-watchlist-button[data-tour-pending]", ".sim-holdings", ".sim-watchlist-button"),
      run: async (driver, cursor) => {
        driver.setWatchlist(["NVDA", ...DEMO_PEER_STOCKS.slice(0, 2)]);
        await showSim(driver, cursor, { holdings: [] });
        const add = q(".sim-watchlist-button");
        if (!add) return;
        add.dataset.tourPending = "true";
        try {
          await cursor.click(".sim-watchlist-button");
          const option = ".sim-add-options:popover-open [data-add-watchlist]:not(:disabled)";
          if (await cursor.waitFor(option, 1500)) {
            await cursor.wait(400);
            await cursor.click(option);
          }
          await cursor.waitFor(".sim-holdings .sim-holding-slider", LOAD_MS);
        } finally {
          delete add.dataset.tourPending;
        }
        await cursor.frameNow();
        cursor.hide();
      },
    },
    {
      id: "sim-capital",
      chapter: "Simulation",
      scopes: ["full", "simulation"],
      title: "Set starting capital and contributions",
      body: "Enter your starting capital. To model dollar-cost averaging, add a Recurring (DCA) amount and choose weekly, biweekly, or monthly deposits.",
      targets: ".sim-capital-block",
      run: async (driver, cursor) => {
        await showSim(driver, cursor);
        await cursor.moveTo("#simCapital");
        await cursor.wait(300);
        await cursor.click("#simDca", { triggerDomClick: false });
        driver.setSim(demoSim({ dcaAmount: 250, dcaCadence: "monthly" }));
        await cursor.wait(400);
        cursor.hide();
      },
    },
    {
      id: "sim-allocate-percent",
      chapter: "Simulation",
      scopes: ["full", "simulation"],
      title: "Add tickers & set allocations",
      body: "Search for a company or ETF to add it, then drag a slider or type a percentage. Anything unassigned stays in cash. Even weights splits capital equally.",
      targets: ".sim-builder",
      mobile: { targets: ".sim-add-row, .sim-alloc-chip, .sim-holdings-head, .sim-holdings" },
      run: async (driver, cursor) => {
        const split = (amount: number) => demoSim({ holdings: [{ ticker: "NVDA", amount }, { ticker: "MSFT", amount: 3_000 }] });
        driver.goSection("simulation");
        driver.setSim(split(2_000));
        if (!(await cursor.waitFor(nvdaSlider, LOAD_MS))) return;
        await cursor.moveTo(nvdaSlider, { rx: 0.2 });
        for (const amount of [3_000, 4_000, 5_000]) {
          if (cursor.isCancelled()) return;
          driver.setSim(split(amount));
          await cursor.wait(260);
        }
        await cursor.moveTo(nvdaSlider, { rx: 0.5 });
      },
    },
    {
      id: "sim-entry-exit",
      chapter: "Simulation",
      scopes: ["simulation"],
      title: "Choose when a simulated trade happens",
      body: "Use Entry date and Exit date on a holding to buy or sell on a specific close or a recent signal change. Selling frees up capital for another holding.",
      targets: either(".sim-entry-menu", ".sim-holdings", "#simCapital"),
      run: async (driver, cursor) => {
        await showSim(driver, cursor);
        if (await expand(cursor, ".sim-entry-toggle", ".sim-entry-menu")) cursor.hide();
      },
    },
    {
      id: "sim-custom-range",
      chapter: "Simulation",
      scopes: ["full", "simulation"],
      title: "Pick a timeframe or custom dates",
      body: "Test over 1, 2, 5, or 10 years, or choose Custom to set your own start and end dates. The earliest date depends on the price history of your holdings.",
      targets: ".sim-ranges, .sim-custom-dates",
      run: async (driver, cursor) => {
        await showSim(driver, cursor);
        await cursor.click(buttonWith(".sim-ranges", "Custom"));
        if (await cursor.waitFor(".sim-custom-dates .sim-date-trigger", 3000)) {
          await cursor.frameNow();
          await cursor.moveTo(".sim-custom-dates .sim-date-trigger");
        }
      },
    },
    {
      id: "sim-benchmark-spy",
      chapter: "Simulation",
      scopes: ["full", "simulation"],
      title: "Compare against a benchmark",
      body: "Choose SPY, QQQ, VOO, or VFV as a benchmark to compare ending value, growth per $100, and annualized return (CAGR) over the same period.",
      targets: ".sim-stage[data-tour-benched], .sim-benchmark-select",
      mobile: { targets: either(".sim-stage[data-tour-benched] .sim-metrics.is-active", ".sim-benchmark-select") },
      cleanup: () => { const stage = q(".sim-stage"); if (stage) delete stage.dataset.tourBenched; },
      run: async (driver, cursor) => {
        await showSim(driver, cursor);
        await cursor.click(".sim-benchmark-select", { triggerDomClick: false });
        driver.setSim(demoSim({ benchmark: "SPY" }));
        await cursor.waitFor(".sim-metrics-compare.is-active", 4000);
        const stage = q(".sim-stage");
        if (stage) stage.dataset.tourBenched = "true";
        cursor.hide();
        await cursor.frameNow();
      },
    },
    {
      id: "sim-follow-signals",
      chapter: "Simulation",
      scopes: ["full", "simulation"],
      title: "Test following Intrisal signals",
      body: "Turn on Follow Intrisal signals and choose which signals trigger buys and sells. The result is compared with the same portfolio left unchanged.",
      targets: either(".sim-signal-card", ".sim-signal-toggle"),
      run: async (driver, cursor) => {
        await showSim(driver, cursor, { holdings: [{ ticker: "NVDA", amount: 10_000 }] });
        const input = await cursor.waitFor(".sim-signal-toggle input:not(:disabled)", LOAD_MS);
        if (!input) return;
        await cursor.click(".sim-signal-toggle", { triggerDomClick: false });
        (q(".sim-signal-toggle input") as HTMLInputElement | null)?.click();
        if (await cursor.waitFor(".sim-signal-picker", 10000)) {
          cursor.hide();
          await cursor.frameNow();
        }
      },
    },
    {
      id: "sim-market-check",
      chapter: "Simulation",
      scopes: ["simulation"],
      title: "Check whether you are beating the market",
      body: "Pick a benchmark ETF and USD or CAD, then enter your cumulative time-weighted return and the date you started. Intrisal shows how far ahead or behind the ETF you are.",
      targets: either(".sim-market-trigger", ".sim-ranges"),
      run: async (driver, cursor) => {
        await showSim(driver, cursor);
        await point(cursor, ".sim-market-trigger");
      },
    },
    {
      id: "sim-save-preset",
      chapter: "Simulation",
      scopes: ["simulation"],
      title: "Save up to three presets",
      body: "Select Save to store this setup in slot I, II, or III, then switch between slots to revisit each one. Presets are kept in this browser.",
      targets: ".sim-presets, #sim-preset-save-menu",
      run: async (driver, cursor) => {
        await showSim(driver, cursor);
        if (await expand(cursor, ".sim-preset-save:not(:disabled)", "#sim-preset-save-menu")) {
          await cursor.wait(500);
          await cursor.click(".sim-preset-save-options > .sim-preset-save-option");
          cursor.hide();
        }
      },
    },
    {
      id: "sim-share",
      chapter: "Simulation",
      scopes: ["simulation"],
      title: "Share your results",
      body: "The share button beside the timeframes turns your simulation results into an image you can save or send.",
      targets: either(".sim-top-tools .sim-share-btn", ".sim-top-tools"),
      run: async (driver, cursor) => {
        await showSim(driver, cursor);
        await cursor.waitFor(".sim-top-tools .sim-share-btn:not(:disabled)", 5000);
        await point(cursor, ".sim-top-tools .sim-share-btn");
      },
    },
    {
      id: "watchlist-overview",
      chapter: "Watchlist",
      scopes: ["full", "watchlist"],
      title: "Compare your saved stocks",
      body: "Compare price, signal, valuation, business model risk, and adjusted P/E. Select a risk rating to open its Risk Outlook, or use Search to find a stock in the list.",
      targets: either(".watch-table-wrap", "article.watch-panel"),
      run: async (driver, cursor) => {
        driver.setWatchlist([...DEMO_WATCHLIST]);
        driver.openMyStocks("watchlist");
        await cursor.waitFor("table.watch-table", LOAD_MS);
        stopWatchEditing();
        scrollTableTo(0, "instant");
        await cursor.frameNow();
        await cursor.waitFor("table.watch-table tbody:not([data-waiting])", 3000);
        scrollTableTo("end");
        await cursor.wait(1100);
        scrollTableTo(0);
      },
    },
    {
      id: "watchlist-lists",
      chapter: "Watchlist",
      scopes: ["full", "watchlist"],
      title: "Create multiple watchlists",
      body: "Select the list name to switch lists, rename one with the pencil, or add a new watchlist. Extra lists and custom names are saved only in this browser.",
      targets: () => [q(".list-picker"), q("#watch-choices:popover-open")],
      run: async (driver, cursor) => {
        driver.openMyStocks("watchlist");
        driver.setWatchlist([...DEMO_WATCHLIST]);
        if (!(await cursor.waitFor(".list-picker", LOAD_MS))) return;
        stopWatchEditing();
        scrollTableTo(0, "instant");
        await cursor.frameNow();
        await cursor.click(".list-picker");
        if (await cursor.waitFor("#watch-choices:popover-open", 1000)) {
          await cursor.moveTo("#watch-choices .list-add", { rx: 0.8 });
        }
      },
    },
    {
      id: "watchlist-sort",
      chapter: "Watchlist",
      scopes: ["watchlist"],
      title: "Sort by any metric",
      body: "Select a column heading to sort by daily change, signal, valuation, risk, or adjusted P/E. Select it again to reverse the order. Your choice is remembered.",
      targets: either(".watch-table-wrap", "article.watch-panel"),
      run: async (driver, cursor) => {
        driver.openMyStocks("watchlist");
        driver.setWatchlist([...DEMO_WATCHLIST]);
        const heading = "table.watch-table th[aria-sort]:nth-of-type(3) button";
        const control = await cursor.waitFor(heading, LOAD_MS);
        if (!control) return;
        stopWatchEditing();
        scrollTableTo(control, "instant");
        await cursor.waitFor("table.watch-table tbody:not([data-waiting])", 3000);
        await cursor.click(heading);
      },
    },
    {
      id: "watchlist-alerts",
      chapter: "Watchlist",
      scopes: ["watchlist"],
      title: "Set signal alerts from the list",
      body: "Select Set alert on any row and choose the signals that should notify you. The button then shows which signals you’re watching.",
      targets: () => {
        const chips = all("table.watch-table tbody .watch-alert-chip").slice(0, 3);
        return chips.length ? chips : [q(".watch-table-wrap")];
      },
      run: async (driver, cursor) => {
        driver.openMyStocks("watchlist");
        driver.setWatchlist([...DEMO_WATCHLIST]);
        const chip = "table.watch-table tbody tr:first-child .watch-alert-chip";
        if (!(await cursor.waitFor("table.watch-table", LOAD_MS))) return;
        stopWatchEditing();
        await cursor.waitFor("table.watch-table tbody:not([data-waiting])", 3000);
        scrollTableTo("end", "instant");
        await cursor.frameNow();
        await cursor.moveTo(chip, { rx: 0.7, ry: 0.75 });
      },
    },
    {
      id: "watchlist-edit-remove",
      chapter: "Watchlist",
      scopes: ["watchlist"],
      title: "Edit & remove stocks anytime",
      body: "Select Edit above the company names, then the × beside any company to remove it. Select Done when you’re finished.",
      targets: either(".watch-table-wrap", "article.watch-panel"),
      cleanup: stopWatchEditing,
      run: async (driver, cursor) => {
        driver.openMyStocks("watchlist");
        driver.setWatchlist([...DEMO_WATCHLIST]);
        const edit = await cursor.waitFor("button.watch-table-edit", LOAD_MS);
        if (!edit) return;
        scrollTableTo(0, "instant");
        if (edit.textContent?.trim() === "Edit") {
          await cursor.click("button.watch-table-edit");
          await cursor.wait(400);
        }
        const remove = 'button.watch-row-remove:not(:disabled):not([aria-label*="NVDA"])';
        if (await cursor.waitFor(remove, 1000)) {
          await cursor.click(remove);
          cursor.hide();
        }
      },
    },
    {
      id: "holdings-overview",
      chapter: "Holdings",
      scopes: ["full", "holdings"],
      title: "See value, gain, and allocation",
      body: "The overview shows market value, unrealized gain, and how much is assigned to targets. Select a holding in the breakdown to highlight its share.",
      targets: either(".hold-overview", "article.holdings-panel", ".hold-entry"),
      run: async (driver, cursor) => {
        await showHoldings(driver, cursor);
        await cursor.frameNow();
        if (await cursor.waitFor(".hold-breakdown ul button", 3000)) {
          await cursor.click(".hold-breakdown ul button");
        }
      },
    },
    {
      id: "holdings-add",
      chapter: "Holdings",
      scopes: ["full", "holdings"],
      title: "Add a holding, cash, or your watchlist",
      body: "Use Add to enter a holding or a USD or CAD cash balance. Add Watchlist brings in stocks you follow with zero shares so you can fill them in later.",
      targets: () => [q(".hold-add-trigger"), q(".hold-add-options[data-open='true']")],
      run: async (driver, cursor) => {
        // Include a ticker the sample portfolio doesn't hold so Add Watchlist is available.
        driver.setWatchlist([...DEMO_WATCHLIST]);
        await showHoldings(driver, cursor);
        if (await expand(cursor, ".hold-add-trigger:not(:disabled)", ".hold-add-options[data-open='true']")) {
          await cursor.moveTo(".hold-add-options[data-open='true'] button:last-child", { rx: 0.9, ry: 0.8 });
        }
      },
    },
    {
      id: "holdings-import",
      chapter: "Holdings",
      scopes: ["full", "holdings"],
      title: "Import a screenshot or CSV",
      body: "Import holdings can read a brokerage screenshot on this device or a CSV with ticker and shares. Review every row before it is saved.",
      targets: () => holdingsImport() ?? q(".hold-position-actions"),
      run: async (driver, cursor) => {
        await showHoldings(driver, cursor);
        await point(cursor, holdingsImport);
      },
    },
    {
      id: "holdings-positions",
      chapter: "Holdings",
      scopes: ["full", "holdings"],
      title: "Compare weights and edit positions",
      body: "Each position shows whether it is over or under target. Targets start at your current weights. Use Edit to change shares, average price, or target, or to remove the holding.",
      targets: either(".hold-position-group:has(.hold-editor-motion:not(.is-closing))", ".hold-position", ".hold-book"),
      run: async (driver, cursor) => {
        await showHoldings(driver, cursor);
        if (await expand(cursor, ".hold-position:has(.hold-company-link) .hold-position-edit", ".hold-editor-motion:not(.is-closing) .hold-form")) {
          cursor.hide();
          await cursor.wait(350);
        }
      },
    },
    {
      id: "mystocks-holdings",
      chapter: "Holdings",
      scopes: ["holdings"],
      title: "Choose what each position shows",
      body: "Use View to show or hide Value, Gain, Weight, Target, Adjusted TTM P/E, Signals, and Business model risk.",
      targets: either(".hold-columns-picker[data-open='true']", ".hold-columns-toggle"),
      run: async (driver, cursor) => {
        await showHoldings(driver, cursor);
        if (await expand(cursor, ".hold-columns-toggle", ".hold-columns-picker[data-open='true']")) cursor.hide();
      },
    },
    {
      id: "holdings-action-plan",
      chapter: "Holdings",
      scopes: ["full", "holdings"],
      title: "Plan a rebalance or a deposit",
      body: "Action plan calculates what to add or trim to reach your targets. Its second tab spreads cash or a new deposit across underweight holdings and skips Sell signals by default. These are calculations only.",
      targets: either(planModal, ".hold-plan-trigger"),
      run: async (driver, cursor) => {
        await showHoldings(driver, cursor);
        const trigger = ".hold-plan-trigger:not(:disabled)";
        if (!(await cursor.waitFor(trigger, 6000))) return;
        await cursor.click(trigger);
        if (!(await cursor.waitFor(planModal, 1500))) return;
        const [rebalance, deploy] = all(planModal + " .hold-plan-mode [role=tab]");
        rebalance?.click();
        await cursor.wait(1200);
        if (deploy) await cursor.click(() => deploy);
        cursor.hide();
      },
    },
    {
      id: "holdings-deploy-cash",
      chapter: "Holdings",
      scopes: ["holdings"],
      title: "Record a purchase made with cash",
      body: "After you buy through your broker, select Deploy on your cash balance to record the shares and cost. Intrisal updates the holding and reduces your cash.",
      targets: either(".hold-position:has(.hold-position-deploy)", ".hold-book"),
      run: async (driver, cursor) => {
        await showHoldings(driver, cursor);
        await point(cursor, ".hold-position-deploy");
      },
    },
    {
      id: "holdings-currency",
      chapter: "Holdings",
      scopes: ["holdings"],
      title: "Switch currency or share",
      body: "View your portfolio in USD or CAD. The share button creates an image of your allocation that includes the total value.",
      targets: ".hold-head-actions, .hold-currency[data-open='true'] .hold-currency-menu",
      run: async (driver, cursor) => {
        await showHoldings(driver, cursor);
        if (await expand(cursor, ".hold-currency-trigger", ".hold-currency[data-open='true'] .hold-currency-menu")) cursor.hide();
      },
    },
    {
      id: "holdings-storage",
      chapter: "Holdings",
      scopes: ["full", "holdings"],
      title: "Your holdings stay private",
      body: "Holdings are encrypted on your account and open when you sign in, with no separate password.",
      targets: ".hold-main-head",
      run: async (driver, cursor) => {
        await showHoldings(driver, cursor);
        await point(cursor, ".hold-main-head .hold-title-group");
      },
    },
    {
      id: "holdings-backtest",
      chapter: "Holdings",
      scopes: ["holdings"],
      title: "Send this portfolio to Simulation",
      body: "Simulation loads this portfolio’s value and current weights so you can see how that allocation would have performed historically.",
      targets: either(".sim-main", ".hold-backtest-trigger"),
      run: async (driver, cursor) => {
        await showHoldings(driver, cursor);
        const trigger = ".hold-backtest-trigger:not(:disabled)";
        if (await cursor.waitFor(trigger, 6000)) {
          driver.setSim((prev) => ({ ...prev, range: "5Y", benchmark: undefined }));
          await cursor.wait(100);
          await cursor.click(trigger);
          if (await cursor.waitFor(".sim-main", LOAD_MS)) {
            cursor.hide();
            await cursor.wait(300);
          }
        } else {
          await cursor.moveTo(".hold-backtest-trigger");
        }
      },
    },
    {
      id: "watchlist-dock-pill",
      chapter: "Watchlist Shortcut",
      scopes: ["full"],
      title: "Jump between watched stocks",
      body: "On stock and other pages, your recently viewed watched stocks sit in this shortcut bar. Open any of them directly, or select the list icon to go to Watchlist.",
      targets: ".layout:not(.home) .watch-strip",
      chrome: "watch",
      run: async (driver, cursor) => {
        driver.setWatchlist([...DEMO_WATCHLIST]);
        driver.openStock("NVDA", "graph");
        if (await cursor.waitFor(".layout:not(.home) .watch-strip .list-tile", 4000)) {
          await cursor.wait(450);
          await cursor.moveTo(".watch-strip .coin");
          await cursor.moveTo(".watch-strip .list-tile");
        }
      },
    },
    {
      id: "finish-help-icon",
      chapter: "Help Anytime",
      scopes: ["full", "home"],
      title: "Replay any page’s walkthrough",
      body: "Select the ? button in the top right anytime for a detailed walkthrough of the page you are on.",
      targets: "#helpBtn",
      run: async (driver, cursor) => {
        driver.goHome();
        await point(cursor, "#helpBtn");
      },
    },
  ];
}

const CHROME_TARGETS = ".sidenav, .layout:not(.home) .watch-dock";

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
  const clearance = getStageClearance(hudOnTop);
  publishStage(clearance);
  const effectivePad = vw <= 640 ? Math.min(pad, 8) : pad;
  const left = Math.max(6, minLeft - effectivePad);
  const top = Math.max(clearance.top - 8, minTop - effectivePad);
  const right = Math.min(vw - 6, maxRight + effectivePad);
  const chromeTarget = elements.some((el) => el.closest(CHROME_TARGETS));
  const bottomLimit = chromeTarget ? vh - 4 : vh - clearance.bottom + 8;
  const bottom = Math.min(bottomLimit, maxBottom + effectivePad);

  if (right <= left || bottom <= top) return null;

  return {
    left,
    top,
    width: Math.max(28, right - left),
    height: Math.max(28, bottom - top),
  };
}

function isPinned(el: Element) {
  for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
    if (window.getComputedStyle(node).position === "fixed") return true;
  }
  return false;
}

function measuredRect(el: Element) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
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
  const steps = useMemo(
    () => scope === "quick"
      ? buildQuickSteps(showLearn)
      : buildSteps(showLearn).filter((s) => s.scopes.includes(scope) && (showLearn || !s.scopes.includes("learn"))),
    [scope, showLearn],
  );
  const mobile = useSyncExternalStore(subscribeMobile, isMobileLayout, () => false);

  const [stepIndex, setStepIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<RectBox | null>(null);
  const [settledStep, setSettledStep] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number; visible: boolean; clicking: boolean }>({
    x: 0,
    y: 0,
    visible: false,
    clicking: false,
  });

  const driverRef = useRef(driver);
  driverRef.current = driver;

  useEffect(() => {
    if (!open) return;
    return () => {
      closeTourOverlays();
      setNavLabelsForced(false);
      document.documentElement.style.removeProperty("--tour-stage-top");
      document.documentElement.style.removeProperty("--tour-stage-bottom");
    };
  }, [open, scope]);

  const currentStep: WalkthroughStep | null = steps[Math.min(stepIndex, Math.max(0, steps.length - 1))] ?? null;
  const copy: StepCopy | null = currentStep && mobile && currentStep.mobile ? { ...currentStep, ...currentStep.mobile } : currentStep;
  const targets = copy?.targets;
  const hudOnTop = mobile && Boolean(currentStep?.chrome);
  const viewRef = useRef({ targets, hudOnTop });

  useLayoutEffect(() => {
    viewRef.current = { targets, hudOnTop };
    const root = document.documentElement;
    if (open && currentStep?.chrome) root.setAttribute("data-walkthrough-chrome", currentStep.chrome);
    else root.removeAttribute("data-walkthrough-chrome");
    q(".walkthrough-hud-copy")?.scrollTo(0, 0);
    return () => root.removeAttribute("data-walkthrough-chrome");
  }, [open, currentStep, targets, hudOnTop]);

  const measureTarget = useCallback(() => {
    const view = viewRef.current;
    if (!open || !currentStep || !view.targets) {
      setSpotlight(null);
      return;
    }
    publishStage(getStageClearance(view.hudOnTop));
    const box = unionRects(resolveElements(view.targets), currentStep.padding ?? 12, view.hudOnTop);
    setSpotlight((prev) => prev && box && prev.left === box.left && prev.top === box.top
      && prev.width === box.width && prev.height === box.height ? prev : box);
  }, [open, currentStep]);

  /** How far the page must scroll to bring this box, or the active target, onto the stage. */
  const framingDelta = useCallback((focus?: Element | null) => {
    const view = viewRef.current;
    const clearance = getStageClearance(view.hudOnTop);
    const stageTop = clearance.top + 8;
    const stageBottom = window.innerHeight - clearance.bottom - 8;
    const stageHeight = Math.max(120, stageBottom - stageTop);

    let minTop = Infinity;
    let maxBottom = -Infinity;
    for (const el of view.targets ? resolveElements(view.targets) : []) {
      const r = measuredRect(el);
      if (!r || isPinned(el)) continue;
      minTop = Math.min(minTop, r.top);
      maxBottom = Math.max(maxBottom, r.bottom);
    }
    const point = focus && !isPinned(focus) ? measuredRect(focus) : null;
    let height = maxBottom - minTop;

    if (point && (!Number.isFinite(minTop) || height > stageHeight) && point.height <= stageHeight) {
      const pointMiddle = point.top + point.height / 2;
      const visibleFromTop = Number.isFinite(minTop) && pointMiddle - minTop < stageHeight - 24 && point.top >= minTop - 8;
      if (!visibleFromTop) {
        minTop = point.top - 12;
        maxBottom = point.bottom + 12;
        height = maxBottom - minTop;
      }
    } else if (point && Number.isFinite(minTop) && (point.top < minTop - 8 || point.bottom > maxBottom + 8)) {
      const span = Math.max(maxBottom, point.bottom) - Math.min(minTop, point.top);
      minTop = span <= stageHeight ? Math.min(minTop, point.top) : point.top;
      maxBottom = span <= stageHeight ? Math.max(maxBottom, point.bottom) : point.bottom;
      height = maxBottom - minTop;
    }
    if (!Number.isFinite(minTop)) return 0;

    if (height <= stageHeight) {
      if (minTop < stageTop || maxBottom > stageBottom) return minTop + height / 2 - (stageTop + stageHeight / 2);
      return 0;
    }
    // Align the top of taller panels cleanly right below the stage header.
    return minTop - stageTop;
  }, []);

  const autoFrameStage = useCallback(async (focus?: Element | null) => {
    if (!open || !currentStep) return;
    measureTarget();
    const deltaY = framingDelta(focus);
    const from = tourScrollTop();
    if (Math.abs(deltaY) > 6 && (deltaY > 0 || from > 0)) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      scrollTourTo(from + deltaY, reduce ? "instant" : "smooth");
      await waitForScroll();
    }
    measureTarget();
  }, [open, currentStep, measureTarget, framingDelta]);

  // Block manual wheel / touch scrolling so the tour feels like a locked, self-driving screen.
  useEffect(() => {
    if (!open) return;
    const blockScroll = (ev: Event) => {
      const t = ev.target instanceof Element ? ev.target : null;
      if (t?.closest(".walkthrough-hud-copy")) return;
      if (ev.cancelable) ev.preventDefault();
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
    let settled = false;
    let reframing = false;
    let lastRetry = 0;
    let lastFocus = null as Element | null;
    const timers = new Set<number>();
    setSettledStep(null);
    closeTourOverlays();
    setNavLabelsForced(false);

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(() => {
          timers.delete(id);
          resolve();
        }, ms);
        timers.add(id);
      });

    const waitFor = async (selector: SingleTarget, timeoutMs = 1800) => {
      const start = performance.now();
      while (!cancelled && performance.now() - start < timeoutMs) {
        const found = querySingle(selector);
        // Inputs styled away inside a visible label still count as present.
        if (found && (measuredRect(found) || (found.matches("input") && found.parentElement && measuredRect(found.parentElement)))) return found;
        await wait(65);
      }
      return null;
    };

    // Like `wait`, a step that was left behind stays paused so it can't touch the page.
    const frameNow = async () => {
      if (!cancelled) await autoFrameStage();
      if (cancelled) await new Promise<void>(() => undefined);
    };

    const placeCursor = (x: number, y: number) => {
      const clearance = getStageClearance(viewRef.current.hudOnTop);
      const maxY = currentStep.chrome ? window.innerHeight - 24 : window.innerHeight - clearance.bottom - 12;
      setCursorPos({
        x: Math.max(4, Math.min(window.innerWidth - 26, x)),
        y: Math.max(clearance.top - 8, Math.min(maxY, y)),
        visible: true,
        clicking: false,
      });
    };

    const moveTo = async (selector: SingleTarget, offset?: { rx?: number; ry?: number }) => {
      const el = await waitFor(selector, 1300);
      if (!el || cancelled) return null;
      const bounds = el.getBoundingClientRect();
      if (bounds.left < 0 || bounds.right > window.innerWidth) {
        el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
      }
      await autoFrameStage(el);
      if (cancelled) return null;
      lastFocus = el;
      const rect = el.getBoundingClientRect();
      // Rest slightly off-center on buttons so their labels stay readable.
      const isButton = el.matches("button, a");
      placeCursor(rect.left + rect.width * (offset?.rx ?? (isButton && rect.width > 90 ? 0.75 : 0.5)),
        rect.top + rect.height * (offset?.ry ?? (isButton ? 0.68 : 0.5)));
      measureTarget();
      await wait(700);
      measureTarget();
      return cancelled ? null : el;
    };

    const click = async (selector: SingleTarget, opts?: { triggerDomClick?: boolean }) => {
      const el = await moveTo(selector);
      if (!el || cancelled) return null;
      await wait(120);
      if (cancelled) return null;
      setCursorPos((prev) => ({ ...prev, clicking: true }));
      await wait(220);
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

    const sweepHorizontally = async (selector: string, fromRatio: number, toRatio: number, durationMs = 1850) => {
      const el = await waitFor(selector, 1600);
      if (!el || cancelled) return;
      await autoFrameStage(el);
      lastFocus = el;
      let rect = el.getBoundingClientRect();
      const stepsCount = 26;
      const stepWait = Math.max(32, Math.round(durationMs / stepsCount));
      for (let i = 0; i <= stepsCount; i++) {
        if (cancelled) return;
        rect = el.getBoundingClientRect();
        const y = rect.top + rect.height * 0.46;
        const t = i / stepsCount;
        const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const x = rect.left + rect.width * (fromRatio + (toRatio - fromRatio) * eased);
        placeCursor(x, y);
        const hit = Array.from(el.querySelectorAll(":scope > rect[fill='transparent']")).find((node) => {
          const r = node.getBoundingClientRect();
          return x >= r.left && x <= r.right;
        });
        (hit ?? el).dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: x, clientY: y }));
        measureTarget();
        await wait(stepWait);
      }
      measureTarget();
    };

    const hide = () => {
      lastFocus = null;
      if (!cancelled) setCursorPos((prev) => ({ ...prev, visible: false, clicking: false }));
    };

    // Steps left behind while a navigation was pending must not steer the next step.
    const guarded = new Proxy({} as WalkthroughDriver, {
      get: (_, name: keyof WalkthroughDriver) => (...args: unknown[]) => {
        if (!cancelled) (driverRef.current[name] as (...values: unknown[]) => void)(...args);
      },
    });

    const cursorApi: CursorAction = {
      moveTo, click, sweepHorizontally, wait, waitFor, frameNow, hide,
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
        await currentStep.run(guarded, cursorApi);
      } catch (error) {
        console.error("Walkthrough step failed", currentStep.id, error);
      } finally {
        if (!cancelled) {
          await wait(120);
          await autoFrameStage(lastFocus?.isConnected ? lastFocus : null);
          if (!cancelled) {
            settled = true;
            setSettledStep(currentStep.id);
          }
        }
      }
    })();

    const poll = window.setInterval(() => {
      measureTarget();
      // Data that arrives late can move the target off the stage.
      if (!settled || reframing) return;
      const focus = lastFocus?.isConnected ? lastFocus : null;
      const from = tourScrollTop();
      const delta = framingDelta(focus);
      if (Math.abs(delta) > 24 && (delta > 0 || from > 0) && Math.abs(delta - lastRetry) > 4) {
        lastRetry = delta;
        reframing = true;
        void autoFrameStage(focus).then(() => {
          reframing = false;
          if (Math.abs(tourScrollTop() - from) > 8) hide();
        });
      }
    }, 200);
    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);
    document.body.addEventListener("scroll", measureTarget, { passive: true });

    return () => {
      cancelled = true;
      currentStep.cleanup?.();
      closeTourOverlays();
      setNavLabelsForced(false);
      timers.forEach((id) => window.clearTimeout(id));
      window.clearInterval(poll);
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
      document.body.removeEventListener("scroll", measureTarget);
    };
  }, [open, stepIndex, currentStep, measureTarget, autoFrameStage, framingDelta]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key === "Escape") {
        ev.preventDefault();
        if (allowSkip) onClose();
      } else if (ev.key === "ArrowRight") {
        ev.preventDefault();
        if (stepIndex >= steps.length - 1) onClose();
        else setStepIndex(stepIndex + 1);
      } else if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        setStepIndex(Math.max(0, stepIndex - 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, stepIndex, steps.length, allowSkip, onClose]);

  if (!open || !currentStep || !copy) return null;

  const isLast = stepIndex >= steps.length - 1;
  const progressPct = ((stepIndex + 1) / steps.length) * 100;

  return (
    <div className="walkthrough-layer" role="dialog" aria-modal="true" aria-label="Intrisal interactive walkthrough"
      data-step={currentStep.id} data-settled={settledStep === currentStep.id || undefined}>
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
              <span className="walkthrough-demo-pill walkthrough-hud-demo">{allowSkip ? "Demo" : "Demo · Required"}</span>
            </div>
            <h3 className="walkthrough-title">{copy.title}</h3>
            <p className="walkthrough-body">{copy.body}</p>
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
