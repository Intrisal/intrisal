"use client";

import { STOCK_RANGE_OPTIONS } from "@/lib/chartRanges";
import type { ProfileSettings } from "@/lib/settings";
import { advancedMetricOptions, isHiddenAdvancedMetric } from "@/lib/companyKpiMetrics";
import { StockHoldingBadge } from "@/components/StockHoldingBadge";
import { InvestLauncher, type InvestDraft } from "@/components/InvestLauncher";
import { StockUnavailable } from "@/components/StockUnavailable";

import { useValuationHistories } from "@/lib/useValuationHistories";
import { useFundamentalRatios } from "@/lib/useFundamentalRatios";
import { useEtfOverview } from "@/lib/useEtfOverview";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import "./landing/market-theme.css";
import "./platform-theme.css";
import { PlatformBackdrop } from "@/components/PlatformBackdrop";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { BrandLogo } from "@/components/BrandLogo";
import { CompanyDescriptionButton } from "@/components/CompanyDescriptionButton";
import type { HoldingsImportChoice, InvestorExperience, OnboardingPhase, WalkthroughPreference } from "@/components/OnboardingModal";
import { HoldingsImportDialog } from "@/components/HoldingsImport";
import type { HoldingPosition } from "@/components/HoldingsSession";
import { openHoldingsPortfolio, saveOpenedHoldings, type RestoredHoldings } from "@/lib/holdingsUnlock";
import "@/components/holdings.css";
import {
  furthestOnboardingProgress,
  isOnboardingProgress,
  readLocalOnboardingProgress,
  writeLocalOnboardingProgress,
  type OnboardingProgress,
} from "@/lib/onboardingProgress";
import { ResearchDisclaimer } from "@/components/ResearchDisclaimer";
import type { BillingAccessStatus } from "@/lib/billing";
import type { EarningsInfo } from "@/lib/filingTypes";
import type { CompanyKpiHistory } from "@/lib/stockStore";
import {
  HelpIcon,
  HomeIcon,
  LearnIcon,
  ListIcon,
  ProfileIcon,
  ResearchIcon,
  SearchIcon,
  SimulationIcon,
  WatchlistIcon,
  HoldingsIcon,
} from "@/components/Icons";
import type { Section } from "@/components/Panels";
import { StockWatchlistButton } from "@/components/StockWatchlistButton";
import { NotificationBell } from "@/components/NotificationBell";
import { SignalAlertButton } from "@/components/SignalAlertButton";
import { useSignalAlerts } from "@/lib/useSignalAlerts";
import { displayCompanyName, exchangeOf, isKnownFund, listingExchange, nameOf, normalizeTicker } from "@/lib/market";
import { SIM_DEFAULT, type SimState } from "@/lib/portfolioSim";
import { prefetchFundamentalSnapshot, useCompanySnapshot } from "@/lib/useCompanyData";
import { prefetchHoldingsMarket } from "@/lib/holdingsMarket";
import { rankStockSearch, useStockSearchDirectory } from "@/lib/useStockSearchDirectory";
import { useQuotes, useStockHistory } from "@/lib/useMarketData";
import { SKY_PAN_MS } from "@/components/landing/intro";
import { decidePlatformArrival, navigateWithCurtain } from "@/lib/routeTransition";
import { signOutAndReload, useSessionUser } from "@/lib/useSessionUser";
import {
  clearLocalWatchlist,
  fetchAccountWatchlist,
  hasMigratedLocalWatchlist,
  markLocalWatchlistMigrated,
  readLocalWatchlist,
  readSavedWatchlist,
  rememberSavedWatchlist,
  saveAccountWatchlist,
} from "@/lib/watchlistStorage";
import "@/components/platform-arrival.css";
import "@/components/stock-comparison.css";
import "@/components/volume-profile.css";
import { AnimatePresence, motion } from "motion/react";
import { MotionSettings } from "@/components/MotionSettings";
import { MENU_MOTION } from "@/components/StockChartMotion";
import "@/components/chart-options.css";

const StockComparison = dynamic(() => import("./StockComparison"));

const Panels = dynamic(() => import("@/components/Panels").then((module) => module.Panels));
const StockAnalysis = dynamic(() => import("@/components/Panels").then((module) => module.StockAnalysis));
const StockDetail = dynamic(() => import("@/components/StockDetail").then((module) => module.StockDetail));
const EdgarFilings = dynamic(() => import("@/components/EdgarFilings").then((module) => module.EdgarFilings));
const EtfAdvanced = dynamic(() => import("@/components/EtfAdvanced").then((module) => module.EtfAdvanced));
const AdvancedKpis = dynamic(() => import("@/components/AdvancedKpis").then((module) => module.AdvancedKpis));
const WalkthroughTour = dynamic(() => import("@/components/WalkthroughTour").then((module) => module.WalkthroughTour));
const BillingModal = dynamic(() => import("@/components/BillingModal").then((module) => module.BillingModal));
const OnboardingModal = dynamic(() => import("@/components/OnboardingModal").then((module) => module.OnboardingModal));
const PaywallGate = dynamic(() => import("@/components/PaywallGate").then((module) => module.PaywallGate));
const WatchlistDigestCard = dynamic(() => import("@/components/WatchlistDigestCard").then((module) => module.WatchlistDigestCard));

import type { WalkthroughDriver, WalkthroughScope } from "@/components/WalkthroughTour";

const STOCK_VIEWS = ["graph", "fundamental", "valuation", "advanced"] as const;
export type StockView = (typeof STOCK_VIEWS)[number];

const DEMO_NVDA_FALLBACK_KPIS: CompanyKpiHistory[] = [
  {
    label: "Data Center Segment Revenue (Annual)",
    unit: "billions",
    currency: "USD",
    dates: ["2023-01-29", "2024-01-28", "2025-01-26"],
    values: [15.01, 47.53, 115.19],
    sourceNote: "Walkthrough sample",
  },
  {
    label: "Gaming Segment Revenue (Annual)",
    unit: "billions",
    currency: "USD",
    dates: ["2023-01-29", "2024-01-28", "2025-01-26"],
    values: [9.07, 10.45, 11.35],
    sourceNote: "Walkthrough sample",
  },
];

type ThemeChoice = "light" | "dark";
type MenuId = "profile" | "help";
type PlatformSection = "home" | "learn" | "simulation" | "watchlist" | "holdings" | "strong-buys";

type NavItem = { id: PlatformSection; href: string; label: string; icon: ReactNode };

function usesCompactHeader(section: Section | "stock") {
  return section === "simulation" || section === "learn" || section === "watchlist" || section === "holdings" || section === "strong-buys";
}

function animateHeaderElement(element: HTMLElement | null, start: DOMRect | null) {
  if (!element || !start) return;
  const end = element.getBoundingClientRect();
  if (!end.width || !end.height || !start.width || !start.height) return;

  const offsetX = start.left - end.left;
  const offsetY = start.top - end.top;
  const scaleX = start.width / end.width;
  const scaleY = start.height / end.height;
  if (Math.abs(offsetX) < 1 && Math.abs(offsetY) < 1 && Math.abs(scaleX - 1) < 0.01 && Math.abs(scaleY - 1) < 0.01) {
    return;
  }
  return element.animate(
    [
      { transformOrigin: "top left", transform: `translate(${offsetX}px, ${offsetY}px) scale(${scaleX}, ${scaleY})` },
      { transformOrigin: "top left", transform: "none" },
    ],
    { duration: 460, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
}

const GRAPH_ONLY_COMPANIES = new Set(["BRK.A", "BRK.B", "BN", "PS"]);
const RESEARCH_PATH = "/research";

const NAV_ITEMS: NavItem[] = [
  { id: "home", href: "/home", label: "Home", icon: <HomeIcon /> },
  { id: "holdings", href: "/holdings", label: "Holdings", icon: <HoldingsIcon /> },
  { id: "watchlist", href: "/watchlist", label: "Watchlist", icon: <WatchlistIcon /> },
  { id: "strong-buys", href: RESEARCH_PATH, label: "Research", icon: <ResearchIcon /> },
  { id: "simulation", href: "/simulation", label: "Simulation", icon: <SimulationIcon /> },
  { id: "learn", href: "/learn", label: "Learn", icon: <LearnIcon /> },
];

function openPlatformPath(href: string, replace = false, state: object | null = null) {
  if (window.location.pathname === href) return;
  // Section pages are URL anchors. Dashboard stays mounted, so the view can change immediately.
  if (replace) window.history.replaceState(null, "", href);
  else window.history.pushState(state, "", href);
}

function sectionFromPath(pathname: string | null): PlatformSection {
  if (pathname === "/learn" || pathname?.startsWith("/learn/")) return "learn";
  if (pathname === "/simulation" || pathname?.startsWith("/simulation/")) return "simulation";
  if (pathname === "/holdings") return "holdings";
  if (pathname === "/watchlist") return "watchlist";
  if (pathname === RESEARCH_PATH) return "strong-buys";
  return "home";
}

function readThemeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem("intrisal-theme-choice");
    if (saved === "light" || saved === "dark") return saved;
    // Migrate removed "auto" preference to a fixed theme.
    if (saved === "auto") {
      const hour = new Date().getHours();
      const resolved: ThemeChoice = hour >= 7 && hour < 19 ? "light" : "dark";
      try {
        localStorage.setItem("intrisal-theme-choice", resolved);
      } catch {}
      return resolved;
    }
  } catch {}
  return "dark";
}

function watchMotionItems(dock: HTMLDivElement) {
  const selector = window.matchMedia("(max-width: 900px)").matches
    ? ".watch-strip[data-watch-motion]"
    : ".watch-strip [data-watch-motion]";
  return Array.from(dock.querySelectorAll<HTMLElement>(selector));
}

function PendingFiling({ ticker, company, period, filed }: {
  ticker: string; company: string; period: string; filed?: boolean;
}) {
  const form = ticker === "NKE" ? (period.endsWith("-05-31") ? "10‑K" : "10‑Q") : null;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const date = new Date(period).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return <div className="stock-analysis-right-controls pending-filing" ref={root}>
    <button className="pending-filing-trigger" type="button" ref={trigger} aria-expanded={open}
      aria-controls={open ? "pending-filing-details" : undefined} onClick={() => setOpen(!open)}>
      <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
        <circle cx="10" cy="10" r="8" /><path d="M10 5.5V10l3 2" />
      </svg>Filing pending
    </button>
    <MotionSettings><AnimatePresence>
    {open && <motion.div key="details" {...MENU_MOTION} id="pending-filing-details" className="pending-filing-details">
      <strong>Why do the quarters differ?</strong>
      <p>{company} has released earnings for the quarter ended {date}, but some financial details are only available in the full {form === "10‑Q" ? "quarterly filing (10‑Q)" : form === "10‑K" ? "annual filing (10‑K)" : "filing"}.</p>
      <p>The remaining charts will update automatically {filed
        ? "when the newly filed figures are available."
        : <>once {company} publishes its {form ?? "full filing"}.</>}</p>
    </motion.div>}
    </AnimatePresence></MotionSettings>
  </div>;
}

const accountPaths = {
  settings: "M10 2h4l.7 2.7 2 .9 2.5-1.1 2 3.5-2 2v4l2 2-2 3.5-2.5-1.1-2 .9L14 22h-4l-.7-2.7-2-.9-2.5 1.1-2-3.5 2-2v-4l-2-2 2-3.5 2.5 1.1 2-.9Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  referrals: "M3 8h18v4H3z M5 12v9h14v-9M12 8v13M12 8C1 8 5-3 12 8c7-11 11 0 0 0",
  home: "M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
  terms: "M5 2h10l4 4v16H5ZM9 10h6m-6 4h6m-6 4h4",
  privacy: "M12 2 3 6c0 9 3 13 9 16 6-3 9-7 9-16ZM8 12l3 3 5-6",
  logout: "M10 3H4v18h6M9 12h12m-5-5 5 5-5 5",
};

function AccountIcon({ name }: { name: keyof typeof accountPaths }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={accountPaths[name]} />
    </svg>
  );
}

export function Dashboard() {
  const pathname = usePathname();
  const router = useRouter();
  const routeSection = sectionFromPath(pathname);
  const SectionPanels = Panels;
  const [account, setAccount] = useState<ProfileSettings | null>(null);
  const [systemTheme, setSystemTheme] = useState(false);
  const [display, setDisplay] = useState({ chart: "Classic", size: "Standard", reduced: false, range: "1Y" });
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>("dark");
  const [themeReady, setThemeReady] = useState(false);
  const [primaryList, setPrimaryList] = useState<string[]>([]);
  const [loadedWatchlistOwner, setLoadedWatchlistOwner] = useState<string | null>(null);
  const [watchlistFailed, setWatchlistFailed] = useState(false);
  const [watchlistRetry, setWatchlistRetry] = useState(0);
  const [selected, setSelected] = useState("");
  const [stockOpen, setStockOpen] = useState(false);
  const [revealHomeWordmark, setRevealHomeWordmark] = useState(false);
  const [homeBoot, setHomeBoot] = useState(false);
  const [homeReturn, setHomeReturn] = useState(false);
  const [homeDigestSettled, setHomeDigestSettled] = useState(false);
  const markHomeDigestSettled = () => setHomeDigestSettled(true);
  const [analysis, setAnalysis] = useState<StockView>("graph");
  const [kpisByTicker, setKpisByTicker] = useState<Record<string, { metrics: CompanyKpiHistory[]; earningsDates?: Record<string, string> }>>({});
  const [quarterlyTicker, setQuarterlyTicker] = useState<string | null>(null);
  const [fundamentalsInUsd, setFundamentalsInUsd] = useState(false);
  const [menu, setMenu] = useState<MenuId | null>(null);
  const [query, setQuery] = useState("");
  const [directoryResults, setDirectoryResults] = useState<{ query: string; rows: [string, string][]; failed?: boolean } | null>(null);
  const searchDirectory = useStockSearchDirectory();
  const [resultsOpen, setResultsOpen] = useState(false);
  const [searchHistory, setSearchHistory] = useState<{ key: string; rows: [string, string][] } | null>(null);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [sim, setSim] = useState<SimState>(SIM_DEFAULT);
  const [investPlan, setInvestPlan] = useState<{ owner: string; draft: InvestDraft } | null>(null);
  const resumeInvest = useRef(false);
  const [walkthrough, setWalkthrough] = useState<{
    open: boolean;
    scope: WalkthroughScope;
    allowSkip: boolean;
  }>({
    open: false,
    scope: "full",
    allowSkip: true,
  });
  const [onboardingPhase, setOnboardingPhase] = useState<OnboardingPhase | null>(null);
  const [setupImport, setSetupImport] = useState<HoldingsImportChoice | null>(null);
  const [setupHoldingsNote, setSetupHoldingsNote] = useState<string | null>(null);
  const setupHoldings = useRef<RestoredHoldings | null>(null);
  const [setupPositions, setSetupPositions] = useState<HoldingPosition[]>([]);
  const [setupDemo, setSetupDemo] = useState<{ theme: "light" | "dark"; experience?: InvestorExperience } | null>(null);
  const [investorExperience, setInvestorExperience] = useState<{ ownerId: string; value: InvestorExperience } | null>(null);
  const [billing, setBilling] = useState<BillingAccessStatus | null>(null);
  const [billingStatus, setBillingStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [billingRetry, setBillingRetry] = useState(0);
  const [earnings, setEarnings] = useState<(EarningsInfo & { ticker: string }) | null>(null);
  const [accountPanel, setAccountPanel] = useState<"settings" | "referrals" | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const onboardingCheckedOwner = useRef<string | null>(null);
  const pendingWelcomeRef = useRef(false);
  const tourInvestResume = useRef(false);
  const walkthroughSnapshot = useRef<{
    watchlist: string[];
    selected: string;
    stockOpen: boolean;
    analysis: StockView;
    sim: SimState;
    pathname: string;
    quarterlyTicker: string | null;
  } | null>(null);
  const [notice, setNotice] = useState<{ message: string; visible: boolean } | null>(null);
  // Same initial value on server + client; useLayoutEffect picks pan vs direct before paint.
  const [skyPhase, setSkyPhase] = useState<"pending" | "panning" | "ready" | "direct">("pending");
  const enterFromLanding = skyPhase === "panning" || skyPhase === "ready";
  const inputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const wordmarkRef = useRef<HTMLButtonElement>(null);
  const headerMotionStart = useRef<{ search: DOMRect | null; wordmark: DOMRect | null } | null>(null);
  const watchDockRef = useRef<HTMLDivElement>(null);
  const watchDockStart = useRef<Map<string, DOMRect> | null>(null);
  const prevRouteSection = useRef(routeSection);
  /** Where stock Back should return (e.g. /simulation with portfolio intact). */
  const [stockReturnPath, setStockReturnPath] = useState("/home");
  const stockReturnScroll = useRef<{ path: string; top: number } | null>(null);
  const { user, loading: sessionLoading } = useSessionUser();
  const watchlistReady = Boolean(user?.id && user.id === loadedWatchlistOwner);
  type Lists = { primaryName?:string; active:string; items:{name:string; stocks:string[]}[] };
  const storageKey = "intrisal:lists:" + user?.id;
  const [savedLists, setSavedLists] = useState<{key:string; data:Lists}>();
  useEffect(() => {
    setSavedLists(undefined);
    if (!user?.id) return;
    try {
      const data = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (Array.isArray(data?.items) && data.items.every((item: Lists["items"][number]) =>
        typeof item?.name === "string" && Array.isArray(item.stocks) && item.stocks.every(t => typeof t === "string"))) {
        setSavedLists({key:storageKey,data});
      }
    } catch { /* Keep the account list available. */ }
  }, [storageKey,user?.id]);
  const lists = savedLists?.key === storageKey ? savedLists.data : {active:"",items:[]};
  const activeList = walkthrough.open ? undefined : lists.items.find(item => item.name === lists.active);
  const watchlist = activeList?.stocks ?? primaryList;
  const { names: watchlistNames } = useQuotes(watchlist);
  function storeLists(data: Lists) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
      setSavedLists({key:storageKey,data});
      return true;
    } catch { toast("Couldn’t save this watchlist on this device."); return false; }
  }
  function setWatchlist(update: (stocks: string[]) => string[]) {
    if (!activeList) return setPrimaryList(update);
    storeLists({...lists, items:lists.items.map(item => item === activeList ? {...item,stocks:update(item.stocks)} : item)});
  }
  useEffect(() => {
    setAccount(null);
    if (!user?.id) return;
    const controller = new AbortController();
    fetch("/api/account", { signal: controller.signal, cache: "no-store" })
      .then(res => res.ok ? res.json() : null)
      .then(value => { if (!controller.signal.aborted) setAccount(value); })
      .catch(() => {});
    return () => controller.abort();
  }, [user?.id]);

  const signalAlerts = useSignalAlerts(user?.id);
  const searchHistoryKey = sessionLoading ? null : "intrisal-recent-searches:" + (user?.id ?? "guest");
  const recentSearches = searchHistory && searchHistory.key === searchHistoryKey ? searchHistory.rows : [];

  useEffect(() => {
    if (!searchHistoryKey) return;
    let rows: [string, string][] = [];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(searchHistoryKey) ?? "[]");
      if (Array.isArray(saved)) {
        rows = saved.filter((entry): entry is [string, string] =>
          Array.isArray(entry) && entry.length === 2 && entry.every((value) => typeof value === "string" && value.length > 0),
        ).slice(0, 5);
      }
    } catch {
      // Recent searches still work in memory when storage is unavailable.
    }
    setSearchHistory({ key: searchHistoryKey, rows });
  }, [searchHistoryKey]);

  const section: Section | "stock" = routeSection === "home" && stockOpen ? "stock" : routeSection;
  const experience = setupDemo ? setupDemo.experience : investorExperience?.ownerId === user?.id ? investorExperience?.value : undefined;
  const showLearn = experience !== "experienced";
  const navItems = NAV_ITEMS.filter((item) => showLearn || item.id !== "learn");
  const navIndex = Math.max(0, navItems.findIndex((item) => item.id === routeSection));
  const isStock = section === "stock";
  // The notice can unmount between analysis tabs. Track its opening for the stock visit here.
  const graphNotice = useRef({ ticker: "", opened: false });
  useLayoutEffect(() => {
    const ticker = isStock ? selected : "";
    if (graphNotice.current.ticker !== ticker) {
      graphNotice.current = { ticker, opened: false };
    }
  }, [isStock, selected]);
  const isHomeHub = routeSection === "home" && !isStock;
  useEffect(() => {
    if (!isHomeHub) setHomeDigestSettled(false);
  }, [isHomeHub]);
  useEffect(() => {
    if (!isHomeHub || homeDigestSettled || !watchlistReady || watchlist.length === 0) return;
    const timer = window.setTimeout(() => setHomeDigestSettled(true), 2500);
    return () => window.clearTimeout(timer);
  }, [isHomeHub, homeDigestSettled, watchlistReady, watchlist.length]);
  const compactSectionHeader = usesCompactHeader(section);
  const watchShortcutKey = watchlistReady ? "intrisal:watch-shortcuts:" + user?.id : null;
  const [watchShortcutHistory, setWatchShortcutHistory] = useState<{ key: string; tickers: string[] } | null>(null);
  useEffect(() => {
    if (!watchShortcutKey) return;
    let tickers: string[] = [];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(watchShortcutKey) ?? "[]");
      if (Array.isArray(saved)) tickers = saved.filter((ticker): ticker is string => typeof ticker === "string").slice(0, 8);
    } catch {
      // Shortcuts still work for this session when storage is unavailable.
    }
    setWatchShortcutHistory({ key: watchShortcutKey, tickers });
  }, [watchShortcutKey]);

  const recentWatchTickers = watchShortcutHistory?.key === watchShortcutKey ? watchShortcutHistory.tickers : [];
  const viewedWatchTicker = isStock && watchlist.includes(selected) ? selected : "";
  useEffect(() => {
    if (!watchShortcutKey || watchShortcutHistory?.key !== watchShortcutKey || walkthrough.open || !viewedWatchTicker
      || watchShortcutHistory.tickers[0] === viewedWatchTicker) return;
    const tickers = [viewedWatchTicker, ...watchShortcutHistory.tickers.filter(ticker => ticker !== viewedWatchTicker)].slice(0, 8);
    setWatchShortcutHistory({ key: watchShortcutKey, tickers });
    try { localStorage.setItem(watchShortcutKey, JSON.stringify(tickers)); } catch { /* Session only. */ }
  }, [watchShortcutKey, watchShortcutHistory, viewedWatchTicker, walkthrough.open]);

  // The shortcut rail is recent-first without reordering the saved watchlist.
  const [expanded, setExpanded] = useState(false);
  const [desktopDock, setDesktopDock] = useState(false);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 901px)");
    const syncDock = () => {
      setDesktopDock(desktop.matches);
      setExpanded(false);
    };
    syncDock();
    desktop.addEventListener("change", syncDock);
    return () => desktop.removeEventListener("change", syncDock);
  }, []);
  const watchShortcuts = walkthrough.open ? watchlist.slice(0, 8) : [...new Set([
    viewedWatchTicker,
    ...recentWatchTickers,
    ...watchlist,
  ])].filter(ticker => ticker && watchlist.includes(ticker));
  const expandable = desktopDock && !isHomeHub && watchShortcuts.length > 8;

  const watchlistOwner = useRef<string | null>(null);
  const watchlistSaveTimer = useRef<number | null>(null);
  const watchlistVersion = useRef<string | null>(null);
  const watchlistSaveQueue = useRef<Promise<void>>(Promise.resolve());
  const skipNextWatchlistSave = useRef(false);

  useEffect(() => {
    if (!user?.id) return;
    try {
      const saved = localStorage.getItem("intrisal-investor-experience:" + user.id);
      if (saved === "beginner" || saved === "experienced") setInvestorExperience({ ownerId: user.id, value: saved });
    } catch { /* Browser storage may be unavailable. */ }
  }, [user?.id]);

  useEffect(() => {
    if (!showLearn && routeSection === "learn") openPlatformPath("/home", true);
  }, [showLearn, routeSection]);

  useEffect(() => {
    if (process.env.NODE_ENV === "development" && new URLSearchParams(window.location.search).get("demo") === "quick-setup") {
      setSetupDemo({ theme: "dark" });
      let saved: string | null = null;
      try { saved = sessionStorage.getItem("intrisal-onboarding-demo"); } catch { /* Session only. */ }
      resumeOnboarding(isOnboardingProgress(saved) ? saved : "appearance");
    }
  }, []);

  useEffect(() => {
    if (setupDemo || sessionLoading) return;
    if (process.env.NODE_ENV === "development" && new URLSearchParams(window.location.search).get("demo") === "quick-setup") return;
    if (!user?.id) {
      onboardingCheckedOwner.current = null;
      pendingWelcomeRef.current = false;
      setOnboardingPhase(null);
      return;
    }
    if (!billing?.hasAccess || onboardingCheckedOwner.current === user.id) return;
    const local = readLocalOnboardingProgress(user.id);
    if (local === "done" && !user.onboardingPending && !isOnboardingProgress(user.onboardingProgress)) {
      onboardingCheckedOwner.current = user.id;
      return;
    }
    const resume = furthestOnboardingProgress(
      isOnboardingProgress(user.onboardingProgress) ? user.onboardingProgress : null,
      local && local !== "done" ? local : null,
    ) ?? (user.onboardingPending ? "appearance" : null);
    if (!resume) return;
    onboardingCheckedOwner.current = user.id;
    resumeOnboarding(resume);
  }, [setupDemo, sessionLoading, user, billing?.hasAccess]);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user?.id) {
      setBilling(null);
      setBillingStatus("idle");
      return;
    }
    let cancelled = false;
    setBillingStatus("loading");
    fetch("/api/bootstrap", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("bootstrap failed");
        return res.json() as Promise<{
          billing: BillingAccessStatus | null;
          billingError?: boolean;
          watchlist?: string[];
          watchlistError?: boolean;
        }>;
      })
      .then((data) => {
        if (cancelled) return;
        if (data.billingError || !data.billing) {
          setBilling(null);
          setBillingStatus("error");
          return;
        }
        setBilling(data.billing);
        setBillingStatus("ready");
        if (Array.isArray(data.watchlist) && !data.watchlistError) {
          setPrimaryList(data.watchlist);
          setLoadedWatchlistOwner(user.id);
          setWatchlistFailed(false);
          watchlistOwner.current = user.id;
        } else if (data.watchlistError) {
          setWatchlistFailed(true);
        }
        if (!data.billing.hasAccess) {
          router.replace("/pricing");
          return;
        }
        try {
          const params = new URLSearchParams(window.location.search);
          let dirty = false;
          const digest = params.get("digest");
          if (digest === "unsubscribed") {
            toast("Watchlist signal emails turned off");
            params.delete("digest");
            dirty = true;
          } else if (digest === "invalid" || digest === "error") {
            toast("Could not update email preference");
            params.delete("digest");
            dirty = true;
          }
          if (params.get("billing") === "success") {
            const days = data.billing.trialDaysLeft ?? 0;
            if (data.billing.reason === "trial" && days > 0) {
              toast(
                `Subscribed · ${days} day${days === 1 ? "" : "s"} left in your free trial before billing starts`,
              );
            } else {
              toast("Subscription confirmed");
            }
            params.delete("billing");
            dirty = true;
          }
          if (dirty) {
            const next = params.toString();
            window.history.replaceState({}, "", next ? `/home?${next}` : "/home");
          }
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBilling(null);
          setBillingStatus("error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sessionLoading, user?.id, router, billingRetry]);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user?.id) {
      watchlistOwner.current = null;
      watchlistVersion.current = null;
      setPrimaryList([]);
      setSelected("");
      setLoadedWatchlistOwner(null);
      setWatchlistFailed(false);
      return;
    }

    const owner = user.id;
    if (watchlistOwner.current !== owner) {
      setPrimaryList(readSavedWatchlist(owner));
      watchlistVersion.current = null;
      setLoadedWatchlistOwner(null);
    }
    watchlistOwner.current = owner;
    setWatchlistFailed(false);

    let cancelled = false;
    let retryTimer: number | undefined;
    (async () => {
      try {
        let { tickers, version } = await fetchAccountWatchlist();
        if (
          tickers.length === 0 &&
          !hasMigratedLocalWatchlist(owner)
        ) {
          const local = readLocalWatchlist(owner);
          if (local.length) {
            ({ tickers, version } = await saveAccountWatchlist(local, version));
          }
          markLocalWatchlistMigrated(owner);
          clearLocalWatchlist(owner);
        }
        if (cancelled || watchlistOwner.current !== owner) return;
        watchlistVersion.current = version;
        skipNextWatchlistSave.current = true;
        setPrimaryList(tickers);
        setSelected((current) => current || tickers[0] || "");
        rememberSavedWatchlist(owner, tickers);
        setLoadedWatchlistOwner(owner);
      } catch {
        if (cancelled || watchlistOwner.current !== owner) return;
        setWatchlistFailed(true);
        retryTimer = window.setTimeout(() => setWatchlistRetry(value => value + 1), 15_000);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
    };
  }, [sessionLoading, user?.id, watchlistRetry]);

  useEffect(() => {
    if (walkthrough.open) return;
    if (!watchlistReady || !user?.id) return;
    if (skipNextWatchlistSave.current) {
      skipNextWatchlistSave.current = false;
      return;
    }
    if (watchlistSaveTimer.current) window.clearTimeout(watchlistSaveTimer.current);
    watchlistSaveTimer.current = window.setTimeout(() => {
      const owner = user.id;
      watchlistSaveQueue.current = watchlistSaveQueue.current.then(async () => {
        if (watchlistOwner.current !== owner) return;
        try {
          const saved = await saveAccountWatchlist(primaryList, watchlistVersion.current);
          if (watchlistOwner.current === owner) watchlistVersion.current = saved.version;
          rememberSavedWatchlist(owner, saved.tickers);
        } catch (error) {
          if (watchlistOwner.current !== owner) return;
          if (error && typeof error === "object" && "status" in error && error.status === 409) {
            toast("Your watchlist changed elsewhere. Reloading the saved list.");
            setLoadedWatchlistOwner(null);
            setWatchlistRetry(value => value + 1);
          } else {
            toast("Watchlist changes could not be saved. Try again when the connection recovers.");
          }
        }
      });
    }, 400);
    return () => {
      if (watchlistSaveTimer.current) window.clearTimeout(watchlistSaveTimer.current);
    };
  }, [primaryList, watchlistReady, user?.id, walkthrough.open]);

  useLayoutEffect(() => {
    const dock = watchDockRef.current;
    // Reset before measuring the reordered shortcuts, including with reduced motion.
    dock?.querySelector<HTMLElement>("#watchRow")?.scrollTo({ top: 0, behavior: "instant" });
    const start = watchDockStart.current;
    watchDockStart.current = null;
    if (!dock || !start || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const animations = watchMotionItems(dock).flatMap((item) => {
      const before = start.get(item.dataset.watchMotion!);
      if (!before) {
        if (item.dataset.watchMotion !== selected || !start.size || start.has("strip")) return [];
        return [item.animate(
          [{ opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1 }],
          { duration: 240, easing: "ease-out" },
        )];
      }
      const after = item.getBoundingClientRect();
      const dx = before.left - after.left;
      const dy = before.top - after.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return [];
      // Keep the scroll snap target stationary while its icon moves.
      const target = item.closest(".layout:not(.home)") ? item.querySelector(".coin-wrap") ?? item : item;
      return [target.animate(
        [{ translate: `${dx}px ${dy}px` }, { translate: "none" }],
        { duration: 460, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      )];
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, [section, selected]);

  useLayoutEffect(() => {
    const start = headerMotionStart.current;
    headerMotionStart.current = null;
    if (!start || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const searchAnimation = animateHeaderElement(searchRef.current, start.search);
    const wordmarkAnimation = animateHeaderElement(wordmarkRef.current, start.wordmark);
    return () => {
      searchAnimation?.cancel();
      wordmarkAnimation?.cancel();
    };
  }, [section]);

  useLayoutEffect(() => {
    const choice = readThemeChoice();
    try {
      setSystemTheme(localStorage.getItem("intrisal-theme-choice") === "system");
      const saved = JSON.parse(localStorage.getItem("intrisal-display") || "{}");
      setDisplay(previous => ({ ...previous, ...saved }));
      if (saved.reduced) document.documentElement.dataset.reduced = "true";
    } catch {}
    setThemeChoice(choice);
    setThemeReady(true);
    document.documentElement.setAttribute("data-theme", choice);
    try {
      setFundamentalsInUsd(localStorage.getItem("intrisal-fundamentals-currency") === "USD");
    } catch {}
  }, []);

  // Decide before paint so a landing arrival can fade the sky and UI in place.
  useLayoutEffect(() => {
    const arrival = decidePlatformArrival();
    if (arrival !== "pan") document.documentElement.classList.remove("platform-arriving");
    setSkyPhase(arrival === "pan" ? "panning" : "direct");
    if (arrival !== "direct") {
      document.documentElement.classList.remove("home-booting");
      return;
    }
    let accountReduced = document.documentElement.dataset.reduced === "true";
    try {
      accountReduced = accountReduced || JSON.parse(localStorage.getItem("intrisal-display") || "{}").reduced === true;
    } catch { /* Keep the live attribute. */ }
    if (accountReduced || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.documentElement.classList.remove("home-booting");
      return;
    }
    setHomeBoot(true);
  }, []);

  useEffect(() => {
    if (skyPhase !== "panning") return;
    const timer = window.setTimeout(() => setSkyPhase("ready"), SKY_PAN_MS);
    return () => window.clearTimeout(timer);
  }, [skyPhase]);

  useEffect(() => {
    if (skyPhase !== "ready" && skyPhase !== "direct") return;
    document.documentElement.classList.remove("platform-arriving");
  }, [skyPhase]);
  useEffect(() => {
    if (!homeBoot) {
      if (skyPhase === "direct" || skyPhase === "ready") {
        document.documentElement.classList.remove("home-booting");
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setHomeBoot(false);
      document.documentElement.classList.remove("home-booting");
    }, 860);
    return () => window.clearTimeout(timer);
  }, [homeBoot, skyPhase]);
  useEffect(() => {
    if (!homeReturn) return;
    const timer = window.setTimeout(() => setHomeReturn(false), 520);
    return () => window.clearTimeout(timer);
  }, [homeReturn]);

  useEffect(() => {
    void import("@/components/Panels");
    void import("@/components/Holdings");
    void import("@/components/StrongBuys");
    void import("@/components/Simulation");
    void import("@/components/LearnFlashcards");
    prefetchHoldingsMarket();
  }, []);

  useEffect(() => {
    if (!themeReady) return;
    document.documentElement.setAttribute("data-theme", themeChoice);
  }, [themeChoice, themeReady]);

  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      const input = inputRef.current;
      const tag = document.activeElement?.tagName ?? "";
      if (ev.key === "/" && document.activeElement !== input && !/INPUT|TEXTAREA/.test(tag)) {
        ev.preventDefault();
        input?.focus();
      }
    }
    function onClick(ev: MouseEvent) {
      const target = ev.target instanceof Element ? ev.target : null;
      if (target?.closest(".walkthrough-layer")) return;
      if (searchRef.current && target && !searchRef.current.contains(target)) {
        setResultsOpen(false);
        setActiveIdx(-1);
      }
      if (target?.closest(".menu, #profileBtn, #helpBtn")) return;
      setMenu(null);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [section]);

  useEffect(() => {
    if (!notice?.visible) return;
    const timer = window.setTimeout(() => {
      setNotice((current) => current === notice ? { ...notice, visible: false } : current);
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function toast(message: string) {
    setNotice({ message, visible: true });
  }

  useEffect(() => {
    if (!systemTheme) return;
    const match = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setThemeChoice(match.matches ? "dark" : "light");
    update();
    match.addEventListener("change", update);
    return () => match.removeEventListener("change", update);
  }, [systemTheme]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.chart = display.chart;
    root.dataset.textSize = display.size;
    root.dataset.reduced = String(display.reduced);
    return () => {
      delete root.dataset.chart;
      delete root.dataset.textSize;
      delete root.dataset.reduced;
    };
  }, [display]);

  function chooseTheme(choice: ThemeChoice | "system") {
    setSystemTheme(choice === "system");
    try { localStorage.setItem("intrisal-theme-choice", choice); } catch {}
    if (choice === "system") return;
    setThemeChoice(choice);
    setThemeReady(true);
  }

  function chooseFundamentalsCurrency(usd: boolean) {
    setFundamentalsInUsd(usd);
    try {
      localStorage.setItem("intrisal-fundamentals-currency", usd ? "USD" : "local");
    } catch {}
  }

  function toggleMenu(id: MenuId, ev: React.MouseEvent) {
    ev.stopPropagation();
    setMenu((open) => (open === id ? null : id));
  }

  function captureSectionMotion(next: Section | "stock", nextTicker?: string) {
    const leavingHome = section === "home" || isStock;
    const enteringHome = next === "home" || next === "stock";
    const reordering = next === "stock" && nextTicker && nextTicker !== selected
      && watchlist.includes(nextTicker) && nextTicker !== watchShortcuts[0];
    if ((leavingHome !== enteringHome || reordering) && watchDockRef.current) {
      const items = watchMotionItems(watchDockRef.current);
      watchDockStart.current = new Map(items.map((item) => [item.dataset.watchMotion!, item.getBoundingClientRect()]));
    }
    if (next !== section && (next === "home" || next === "stock" || usesCompactHeader(next))) {
      headerMotionStart.current = {
        search: searchRef.current?.getBoundingClientRect() ?? null,
        wordmark: usesCompactHeader(next) ? wordmarkRef.current?.getBoundingClientRect() ?? null : null,
      };
    }
  }

  useEffect(() => {
    if (routeSection !== "home") setStockOpen(false);
    if (routeSection === "simulation") {
      setResultsOpen(false);
      setActiveIdx(-1);
      setQuery("");
      const saved = stockReturnScroll.current;
      if (saved?.path === "/simulation") {
        const top = saved.top;
        stockReturnScroll.current = null;
        window.requestAnimationFrame(() => {
          const main = document.querySelector("main.center");
          if (main instanceof HTMLElement) main.scrollTop = top;
        });
      }
    }
    // Only replay the home wordmark when actually arriving on Home from another section.
    if (routeSection === "home" && prevRouteSection.current !== "home") {
      setRevealHomeWordmark(true);
      setHomeReturn(true);
    } else if (routeSection !== "home") {
      setRevealHomeWordmark(false);
      setHomeReturn(false);
    }
    prevRouteSection.current = routeSection;
  }, [routeSection]);

  useEffect(() => {
    if (pathname === "/home") {
      setStockOpen(false);
      return;
    }
    const match = /^\/home\/(graph|fundamental|valuation|advanced)\/([a-z0-9.-]+)$/i.exec(pathname ?? "");
    if (!match) return;
    setSelected(normalizeTicker(match[2]));
    setAnalysis(match[1].toLowerCase() as StockView);
    setStockOpen(true);
    setRevealHomeWordmark(false);
  }, [pathname]);

  // The platform layout owns the unsaved workspace for the duration of the visit.
  // Explicit presets are stored separately for future visits.
  useEffect(() => {
    function resetRestoredPage(event: PageTransitionEvent) {
      if (event.persisted) setSim(SIM_DEFAULT);
    }
    window.addEventListener("pageshow", resetRestoredPage);
    return () => window.removeEventListener("pageshow", resetRestoredPage);
  }, []);

  function goHome() {
    captureSectionMotion("home");
    setStockOpen(false);
    setResultsOpen(false);
    setActiveIdx(-1);
    setQuery("");
    setMenu(null);
    setRevealHomeWordmark(true);
    setHomeReturn(true);
    if (pathname !== "/home") openPlatformPath("/home");
  }

  function bumpWatchlist(tk: string, list = watchlist) {
    return [tk, ...list.filter((x) => x !== tk)];
  }

  function addToWatchlist(tk: string) {
    if (!watchlistReady && !walkthrough.open) return;
    if (watchlist.includes(tk)) return;
    setWatchlist((list) => bumpWatchlist(tk, list));
    setSelected(tk);
    toast(tk + " added to your watchlist");
  }

  function removeFromWatchlist(tk: string) {
    if (!watchlistReady && !walkthrough.open) return;
    if (!watchlist.includes(tk)) return;
    setWatchlist((list) => {
      const next = list.filter((x) => x !== tk);
      if (!isStock) {
        setSelected((current) => (current === tk ? (next[0] || "") : current));
      }
      return next;
    });
    toast(tk + " removed from your watchlist");
  }

  function createWatchlist() {
    captureSectionMotion("watchlist");
    setStockOpen(false);
    if (pathname !== "/watchlist") openPlatformPath("/watchlist");
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  function openHoldings(draft?: InvestDraft) {
    if (!user) return;
    setInvestPlan(draft ? { owner: user.id, draft } : null);
    captureSectionMotion("holdings");
    setStockOpen(false);
    setResultsOpen(false);
    setQuery("");
    openPlatformPath("/holdings");
  }

  const portfolioReturn = useRef<object | null>(null);
  function showStock(tk: string) {
    // Remember the section we left so stock Back restores it (Simulation portfolio, etc.).
    if (!(routeSection === "home" && stockOpen)) {
      const main = document.querySelector("main.center");
      if (routeSection === "simulation" && main instanceof HTMLElement) {
        stockReturnScroll.current = { path: "/simulation", top: main.scrollTop };
      } else {
        stockReturnScroll.current = null;
      }
      portfolioReturn.current = pathname === RESEARCH_PATH && window.history.state?.portfolioReturn
        ? { portfolioReturn: window.history.state.portfolioReturn } : null;
      setStockReturnPath(
        routeSection === "home"
          ? "/home"
          : (pathname && !pathname.startsWith("/home/") ? pathname : "/home"),
      );
    }
    setAnalysis("graph");
    setSelected(tk);
    captureSectionMotion("stock", tk);
    setStockOpen(true);
    setRevealHomeWordmark(false);
    const next = "/home/graph/" + encodeURIComponent(tk);
    if (pathname === next) return;
    openPlatformPath(next);
  }

  function leaveStock() {
    const target = stockReturnPath || "/home";
    captureSectionMotion(target === "/home" ? "home" : sectionFromPath(target));
    setRevealHomeWordmark(target === "/home");
    if (target === "/home") {
      setStockOpen(false);
      setHomeReturn(true);
      if (pathname !== "/home") openPlatformPath("/home");
      return;
    }
    // Keep stockOpen until route leaves /home so we don't flash the home hub.
    if (pathname !== target) openPlatformPath(target, false, portfolioReturn.current);
  }

  function selectAnalysis(view: StockView) {
    if (view === analysis) return;
    setAnalysis(view);
    window.history.pushState(null, "", "/home/" + view + "/" + encodeURIComponent(selected));
  }

  function openStock(tk: string) {
    showStock(tk);
  }

  function goToSection(item: NavItem) {
    if (item.id === "strong-buys") {
      openStrongBuys();
      return;
    }
    captureSectionMotion(item.id);
    if (item.id === "home") {
      setStockOpen(false);
      setResultsOpen(false);
      setActiveIdx(-1);
      setQuery("");
      setMenu(null);
      setRevealHomeWordmark(true);
      setHomeReturn(true);
    }
    if (item.id === "simulation") {
      setResultsOpen(false);
      setActiveIdx(-1);
      setQuery("");
    }
    if (pathname !== item.href) openPlatformPath(item.href);
  }

  function openStrongBuys() {
    setResultsOpen(false);
    setActiveIdx(-1);
    setQuery("");
    captureSectionMotion("strong-buys");
    if (pathname !== RESEARCH_PATH) openPlatformPath(RESEARCH_PATH);
  }

  function currentPageScope(): Exclude<WalkthroughScope, "full"> {
    if (isStock) return "stock";
    if (routeSection === "learn") return "learn";
    if (routeSection === "simulation") return "simulation";
    if (routeSection === "watchlist" || routeSection === "holdings") return routeSection;
    if (routeSection === "strong-buys") return "strong-buys";
    return "home";
  }

  function startWalkthrough(scope: WalkthroughScope = "full", options?: { allowSkip?: boolean }) {
    if (watchlistSaveTimer.current) {
      window.clearTimeout(watchlistSaveTimer.current);
      watchlistSaveTimer.current = null;
    }
    if (!walkthrough.open) {
      walkthroughSnapshot.current = {
        watchlist: [...primaryList],
        selected,
        stockOpen,
        analysis,
        sim: {
          ...sim,
          holdings: sim.holdings.map((h) => ({ ...h })),
        },
        pathname: pathname || "/home",
        quarterlyTicker,
      };
    }
    setQuarterlyTicker(null);
    setMenu(null);
    setResultsOpen(false);
    setQuery("");
    setWalkthrough({ open: true, scope, allowSkip: options?.allowSkip ?? true });
  }

  function rememberOnboarding(progress: OnboardingProgress | "done") {
    const demo = Boolean(setupDemo) || (process.env.NODE_ENV === "development" && new URLSearchParams(window.location.search).get("demo") === "quick-setup");
    if (demo) {
      try {
        if (progress === "done") sessionStorage.removeItem("intrisal-onboarding-demo");
        else sessionStorage.setItem("intrisal-onboarding-demo", progress);
      } catch { /* Session only. */ }
      return;
    }
    if (!user?.id) return;
    writeLocalOnboardingProgress(user.id, progress);
    void fetch("/api/auth/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(progress === "done" ? { complete: true } : { progress }),
    }).catch(() => {});
  }

  function resumeOnboarding(progress: OnboardingProgress) {
    rememberOnboarding(progress);
    if (progress === "walkthrough-quick" || progress === "walkthrough-full") {
      pendingWelcomeRef.current = true;
      setOnboardingPhase(null);
      startWalkthrough(progress === "walkthrough-quick" ? "quick" : "full");
      return;
    }
    pendingWelcomeRef.current = progress === "welcome";
    setOnboardingPhase(progress);
  }

  function handleSelectWalkthrough(preference: WalkthroughPreference) {
    pendingWelcomeRef.current = true;
    setOnboardingPhase(null);
    rememberOnboarding(preference === "quick" ? "walkthrough-quick" : "walkthrough-full");
    startWalkthrough(preference === "quick" ? "quick" : "full");
  }

  useEffect(() => {
    if (onboardingPhase !== "holdings") {
      setSetupImport(null);
      return;
    }
    if (setupDemo || !user?.id) {
      setupHoldings.current = null;
      setSetupPositions([]);
      setSetupHoldingsNote(setupDemo ? "This demo does not save holdings to your account." : null);
      return;
    }
    let cancelled = false;
    setSetupHoldingsNote(null);
    void openHoldingsPortfolio(user.id).then((opened) => {
      if (cancelled) return;
      if (!opened || opened === "unavailable" || opened === "legacy") {
        setupHoldings.current = null;
        setSetupPositions([]);
        setSetupHoldingsNote(opened === "legacy"
          ? "Open Holdings once to finish the previous holdings password, or skip for now."
          : "Open Holdings once on a device that already shows them. After that, they open whenever you sign in.");
        return;
      }
      setupHoldings.current = opened;
      setSetupPositions(opened.positions);
    }).catch(() => {
      if (!cancelled) setSetupHoldingsNote("Holdings could not be opened. You can skip for now and try again from Holdings.");
    });
    return () => { cancelled = true; };
  }, [onboardingPhase, setupDemo, user?.id]);

  function continueAfterHoldings() {
    setSetupImport(null);
    setOnboardingPhase("choose");
    rememberOnboarding("choose");
  }

  function saveExperience(value: InvestorExperience) {
    if (setupDemo) setSetupDemo({ ...setupDemo, experience: value });
    else if (user?.id) {
      setInvestorExperience({ ownerId: user.id, value });
      try { localStorage.setItem("intrisal-investor-experience:" + user.id, value); } catch { /* Session only. */ }
    }
  }

  function handleSelectExperience(value: InvestorExperience) {
    saveExperience(value);
    setOnboardingPhase("help");
    rememberOnboarding("help");
  }

  function dismissOnboardingWelcome() {
    pendingWelcomeRef.current = false;
    setOnboardingPhase(null);
    rememberOnboarding("done");
  }

  function stopWalkthrough() {
    const snap = walkthroughSnapshot.current;
    walkthroughSnapshot.current = null;
    setWalkthrough({ open: false, scope: "full", allowSkip: true });
    setResultsOpen(false);
    setQuery("");
    setActiveIdx(-1);
    if (snap) {
      skipNextWatchlistSave.current = true;
      setPrimaryList(snap.watchlist);
      setSelected(snap.selected);
      setAnalysis(snap.analysis);
      setSim(snap.sim);
      setQuarterlyTicker(snap.quarterlyTicker);
      setStockOpen(snap.stockOpen);
      const targetPath = snap.pathname || "/home";
      if (pathname !== targetPath) openPlatformPath(targetPath);
    }
    window.scrollTo({ top: 0 });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    if (pendingWelcomeRef.current) {
      pendingWelcomeRef.current = false;
      setOnboardingPhase("welcome");
      rememberOnboarding("welcome");
    }
  }

  const walkthroughDriver: WalkthroughDriver = {
    goHome: () => {
      captureSectionMotion("home");
      setStockOpen(false);
      setResultsOpen(false);
      setActiveIdx(-1);
      setQuery("");
      setRevealHomeWordmark(true);
      setHomeReturn(true);
      if (pathname !== "/home") openPlatformPath("/home");
    },
    goSection: (sec) => {
      const nav = NAV_ITEMS.find((item) => item.id === sec);
      if (nav) goToSection(nav);
    },
    openMyStocks: (tab) => {
      captureSectionMotion(tab);
      setStockOpen(false);
      setResultsOpen(false);
      setActiveIdx(-1);
      setQuery("");
      const target = tab === "holdings" ? "/holdings" : "/watchlist";
      if (pathname !== target) openPlatformPath(target);
    },
    openStock: (tk, view = "graph") => {
      const normalized = normalizeTicker(tk);
      setAnalysis(view);
      setSelected(normalized);
      captureSectionMotion("stock", normalized);
      setStockOpen(true);
      setRevealHomeWordmark(false);
      const next = "/home/" + view + "/" + encodeURIComponent(normalized);
      if (pathname !== next) openPlatformPath(next);
    },
    selectAnalysis: (view) => {
      setAnalysis(view);
      if (selected) {
        window.history.pushState(null, "", "/home/" + view + "/" + encodeURIComponent(selected));
      }
    },
    setSearch: (value, openResults) => {
      setQuery(value);
      if (!openResults || !value.trim()) {
        setResultsOpen(false);
        setActiveIdx(-1);
      } else {
        const matches = rankStockSearch(value, searchDirectory);
        setActiveIdx(matches.length ? 0 : -1);
        setResultsOpen(true);
      }
    },
    setWatchlist: (updater) => {
      setPrimaryList((prev) => (typeof updater === "function" ? updater(prev) : updater));
    },
    setSim: (updater) => {
      setSim((prev) => (typeof updater === "function" ? updater(prev) : updater));
    },
  };

  function runSearch(value: string) {
    setQuery(value);
    const matches = rankStockSearch(value, searchDirectory);
    setActiveIdx(value.trim() && matches.length ? 0 : -1);
    setResultsOpen(true);
  }

  function closeResults() {
    setResultsOpen(false);
    setActiveIdx(-1);
  }

  useEffect(() => {
    const term = query.trim();
    if (!resultsOpen || term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch("/api/stock/search?q=" + encodeURIComponent(term), { signal: controller.signal })
        .then(response => {
          if (!response.ok) throw new Error("Stock search unavailable");
          return response.json() as Promise<[string, string][]>;
        })
        .then((rows) => {
          if (!controller.signal.aborted) setDirectoryResults({ query: term, rows });
        })
        .catch(() => {
          if (!controller.signal.aborted) setDirectoryResults({ query: term, rows: [], failed: true });
        });
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, resultsOpen]);

  const searchTerm = query.trim();
  const resolvedSearch = directoryResults?.query === searchTerm ? directoryResults : null;
  const showRecentSearches = !searchTerm && !walkthrough.open;
  const showSearchMenu = resultsOpen && (Boolean(searchTerm) || (showRecentSearches && recentSearches.length > 0));
  const matches = showRecentSearches ? recentSearches : !showSearchMenu ? []
    : rankStockSearch(searchTerm, searchDirectory, resolvedSearch?.rows ?? []);
  const searchStatus = searchTerm.length < 2 ? "Type at least two characters to search."
    : !resolvedSearch ? "Searching…"
    : resolvedSearch.failed ? "Search unavailable. Try again."
    : `No matches for “${searchTerm}”.`;

  function rememberSearch(ticker: string, name: string) {
    if (!searchHistoryKey || walkthrough.open) return;
    const entry: [string, string] = [ticker, name];
    const rows = [entry, ...recentSearches.filter(([recent]) => recent !== ticker)].slice(0, 5);
    setSearchHistory({ key: searchHistoryKey, rows });
    try {
      localStorage.setItem(searchHistoryKey, JSON.stringify(rows));
    } catch {
      // The in-memory list is still available.
    }
  }

  function clearRecentSearches() {
    if (!searchHistoryKey) return;
    setSearchHistory({ key: searchHistoryKey, rows: [] });
    try {
      localStorage.removeItem(searchHistoryKey);
    } catch {
      // The in-memory list is already cleared.
    }
    inputRef.current?.focus({ preventScroll: true });
    closeResults();
  }

  function pickResult(tk: string) {
    const name = matches.find(([ticker]) => ticker === tk)?.[1] ?? nameOf(tk);
    rememberSearch(tk, name);
    setQuery("");
    closeResults();
    showStock(tk);
    toast(tk + " · " + name);
  }

  function addResult(tk: string) {
    rememberSearch(tk, matches.find(([ticker]) => ticker === tk)?.[1] ?? nameOf(tk));
    addToWatchlist(tk);
    setQuery("");
    closeResults();
  }

  const selectedIsWatched = watchlist.includes(selected);
  const [compareTicker, setCompareTicker] = useState("");
  useEffect(() => { setCompareTicker(""); }, [selected, analysis, isStock]);
  const { snapshot, loading: snapshotLoading, notFound: stockNotFound } = useCompanySnapshot(isStock ? selected : "", true, analysis !== "fundamental", analysis === "fundamental");
  const selectedSnapshot = snapshot?.ticker === selected ? snapshot : null;
  const fullSnapshot = selectedSnapshot && !("view" in selectedSnapshot) ? selectedSnapshot : null;
  const selectedSnapshotLoading = snapshotLoading || (snapshot !== null && selectedSnapshot === null);
  const selectedCompanyName = displayCompanyName(selected, selectedSnapshot?.name);
  const companyNamePending = selectedSnapshotLoading && selectedCompanyName === selected;
  const isGraphOnlyCompany = GRAPH_ONLY_COMPANIES.has(normalizeTicker(selected));
  const isFund = isKnownFund(selected) || selectedSnapshot?.isFund === true;
  const analysisUnavailableReason = isGraphOnlyCompany && !isFund ? "Unavailable for holdings companies" : null;
  // KPI availability is independent of the company snapshot and price chart.
  const kpiTicker = isStock && selected && !isFund && !analysisUnavailableReason ? selected : null;
  const kpiData = kpiTicker ? kpisByTicker[kpiTicker] : undefined;
  const kpis = kpiData?.metrics;
  const advancedOpen = analysis === "advanced";
  const shouldLoadKpis = advancedOpen || selectedSnapshot?.hasAdvancedKpis === true;
  const refreshKpis = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!kpiTicker || !shouldLoadKpis) return;
    const controller = new AbortController();
    const ticker = kpiTicker;
    let busy = false;
    let fetchedAt = 0;
    function remember(data: (typeof kpisByTicker)[string]) {
      setKpisByTicker(existing => {
        if (!data.metrics.length && existing[ticker]?.metrics.length) return existing;
        if (JSON.stringify(existing[ticker]) === JSON.stringify(data)) return existing;
        const next = { ...existing };
        delete next[ticker];
        next[ticker] = data;
        if (Object.keys(next).length > 8) delete next[Object.keys(next)[0]];
        return next;
      });
    }
    async function loadKpis() {
      if (busy || document.hidden || Date.now() - fetchedAt < 30000) return;
      busy = true;
      try {
        const response = await fetch(`/api/stock/${encodeURIComponent(ticker)}/kpis?includeDates=1`, { signal: controller.signal });
        if (!response.ok) throw new Error("Advanced data unavailable");
        const data = await response.json() as { metrics: CompanyKpiHistory[]; earningsDates: Record<string, string> };
        if (controller.signal.aborted) return;
        fetchedAt = Date.now();
        remember(data);
      } catch {
        if (!controller.signal.aborted) remember({ metrics: [] });
      } finally {
        busy = false;
      }
    }
    // Preserve the in-flight prefetch when a user opens Advanced.
    refreshKpis.current = loadKpis;
    void loadKpis();
    return () => {
      controller.abort();
      refreshKpis.current = null;
    };
  }, [kpiTicker, shouldLoadKpis]);
  useEffect(() => {
    if (!advancedOpen || !kpiTicker) return;
    void import("@/components/AdvancedKpis").catch(() => {});
    const refresh = () => refreshKpis.current?.();
    refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [kpiTicker, advancedOpen]);
  const tourDemoStock = walkthrough.open && selected === "NVDA";
  const tourHasLiveKpis = useMemo(() => tourDemoStock && Boolean(kpis && advancedMetricOptions("NVDA", kpis).length), [tourDemoStock, kpis]);
  // Keep the tab available while live metrics load; fall back to the sample only once loading settles.
  const advancedMetrics = !tourDemoStock || tourHasLiveKpis ? kpis
    : advancedOpen && !kpis ? undefined : DEMO_NVDA_FALLBACK_KPIS;
  const [previousAdvanced, setPreviousAdvanced] = useState(false);
  const checkingTabs = !isFund && !tourDemoStock && selectedSnapshotLoading && !selectedSnapshot;
  const showAdvanced = isFund || tourDemoStock || (checkingTabs ? previousAdvanced : (advancedMetrics ? advancedMetrics.some(m => !isHiddenAdvancedMetric(m.label)) : Boolean(selectedSnapshot?.hasAdvancedKpis)));
  useEffect(() => {
    if (!checkingTabs && !isFund) setPreviousAdvanced(showAdvanced);
  }, [checkingTabs, isFund, showAdvanced]);
  const canUseCompanyAnalysis = !isFund && !analysisUnavailableReason;
  const mightHaveNoData = isStock && !isFund && !selectedSnapshotLoading &&
    selectedSnapshot?.sources?.fundamentals === "unavailable" &&
    selectedSnapshot.price == null && selectedSnapshot.evNopat == null &&
    !selectedSnapshot.revenueHistory?.length && !selectedSnapshot.valuationPoints?.length && !showAdvanced;
  const valuationSource = selectedSnapshot?.priceAsOf
    ? selectedSnapshot.priceAsOf + ":" + (selectedSnapshot.filingDates?.revenue.at(-1) ?? "") : undefined;
  const [valuationIntent, setValuationIntent] = useState("");
  const wantsValuation = analysis === "valuation" || compareTicker === selected || valuationIntent === selected || mightHaveNoData;
  const valuationHistories = useValuationHistories(
    isStock && canUseCompanyAnalysis && !sessionLoading && selectedSnapshot && wantsValuation ? selected : "", valuationSource);
  const stockAnalysis = isFund ? (analysis === "advanced" ? "advanced" : "graph")
    : canUseCompanyAnalysis && (analysis !== "advanced" || showAdvanced || selectedSnapshotLoading) ? analysis : "graph";
  const storedCharts = fullSnapshot?.projectedFundamentals?.charts;
  const fallbackRatios = useFundamentalRatios(selected, isStock && Boolean(selected) && !isFund && !storedCharts &&
    (Boolean(fullSnapshot) && stockAnalysis === "fundamental" || mightHaveNoData));
  const fundamentalRatios = storedCharts ? { data: storedCharts, loading: false } : fallbackRatios;
  const etfOverview = useEtfOverview(isStock && isFund ? selected : null);
  // Start the request while the chart's JavaScript chunk is still downloading.
  const graphHistory = useStockHistory(isStock && (stockAnalysis === "graph" || mightHaveNoData) ? selected : "", selectedSnapshot?.priceAsOf);
  const emptyPriceHistory = graphHistory.notFound || (graphHistory.history !== null && graphHistory.history.closes.length === 0);
  const emptyFundamentals = fundamentalRatios.unavailable ||
    (fundamentalRatios.data !== null && Object.values(fundamentalRatios.data).every(series => !series || !("values" in series) || !series.values.length));
  const emptyValuation = valuationHistories.daily?.daily.length === 0 && valuationHistories.adjustedPe?.daily.length === 0;
  const stockHasNoData = mightHaveNoData && emptyPriceHistory && emptyFundamentals && emptyValuation;
  const stockUnavailableScope = stockNotFound ? "not-found"
    : stockHasNoData ? "stock"
    : selectedSnapshot && !selectedSnapshotLoading && stockAnalysis === "graph" && emptyPriceHistory ? "graph"
    : !selectedSnapshotLoading && stockAnalysis === "fundamental" &&
      selectedSnapshot?.sources?.fundamentals === "unavailable" && emptyFundamentals ? "fundamental"
    : null;
  const fundamentalsCurrency = fullSnapshot?.reportingCurrency;
  const showPeriodSwitch = stockAnalysis === "fundamental" && !fullSnapshot?.fundamentalFrequency
    && Boolean(fullSnapshot?.quarterlyFundamentals);
  const quarterlyFundamentals = showPeriodSwitch && quarterlyTicker === selected;
  const periodToggleRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const toggle = periodToggleRef.current;
    if (!toggle) return;
    const buttons = toggle.querySelectorAll("button");
    const update = () => {
      const active = toggle.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
      if (!active) return;
      toggle.style.setProperty("--period-highlight-offset", `${active.offsetLeft}px`);
      toggle.style.setProperty("--period-highlight-width", `${active.getBoundingClientRect().width}px`);
      toggle.dataset.highlightReady = "true";
    };
    update();
    const observer = new ResizeObserver(update);
    buttons.forEach(button => observer.observe(button));
    return () => observer.disconnect();
  }, [showPeriodSwitch, quarterlyFundamentals]);
  const showCurrencySwitch = stockAnalysis === "fundamental" && !fullSnapshot?.fundamentalFrequency
    && fundamentalsCurrency && fundamentalsCurrency !== "USD";
  const wordmark = (
    <h1 className="wordmark" data-home-reveal={revealHomeWordmark}>
      <button ref={wordmarkRef} type="button" onClick={goHome} aria-label="Intrisal home">
        {Array.from("Intrisal", (letter, index) => (
          <span key={index} aria-hidden="true" style={{ animationDelay: `${(homeBoot ? 0 : 360) + index * 28}ms` }}>{letter}</span>
        ))}
      </button>
    </h1>
  );

  function onSearchKey(ev: React.KeyboardEvent<HTMLInputElement>) {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      if (!showSearchMenu || !matches.length) return;
      setActiveIdx((idx) => (ev.key === "ArrowDown" ? Math.min(idx + 1, matches.length - 1) : Math.max(idx - 1, 0)));
    } else if (ev.key === "Enter" && showSearchMenu) {
      const match = matches[Math.max(0, activeIdx)];
      if (match) pickResult(match[0]);
    } else if (ev.key === "Escape") {
      closeResults();
      ev.currentTarget.blur();
    }
  }


  return (
    <>
      <div
        className={
          "platform-sky" +
          (skyPhase !== "panning" ? " is-ready" : "")
        }
        aria-hidden="true"
      >
        <PlatformBackdrop />
      </div>
      <div
        className={
          "shell" +
          (enterFromLanding ? " platform-enter" : "") +
          (skyPhase === "ready" || skyPhase === "direct" ? " is-enter-ready" : "")
        }
      >
        <header className={isStock ? "topbar stock-topbar" : compactSectionHeader ? "topbar section-topbar" : "topbar"}><div className="left">
            {isStock ? (
              <button
                type="button"
                className="icon-btn stock-back-btn"
                aria-label={
                  stockReturnPath === "/simulation"
                    ? "Back to Simulation"
                    : stockReturnPath === RESEARCH_PATH
                      ? "Back to Research"
                      : stockReturnPath === "/watchlist" || stockReturnPath === "/holdings"
                        ? (stockReturnPath === "/holdings" ? "Back to Holdings" : "Back to Watchlist")
                        : stockReturnPath === "/learn"
                          ? "Back to Learn"
                          : "Back"
                }
                data-tooltip="Back"
                onClick={leaveStock}
              >
                <svg viewBox="0 0 20 20" width="18" height="18" fill="none" aria-hidden="true">
                  <path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            ) : null}
            <button
              className="icon-btn"
              id="profileBtn"
              aria-label="Profile"
              aria-haspopup="true"
              aria-controls="profileMenu"
              aria-expanded={menu === "profile"}
              onClick={(ev) => toggleMenu("profile", ev)}
            >
              <ProfileIcon />
            </button>
            <div
              className={"menu left-menu menu-compact" + (menu === "profile" ? " open" : "")}
              id="profileMenu"
              role="menu"
              aria-label="Profile menu"
              inert={menu !== "profile"}
              onClick={(ev) => ev.stopPropagation()}
            >
              {user ? (
                <>
                  <div className="profile-identity">
                    <span aria-hidden="true">{account?.avatar
                      ? <img src={account.avatar} alt="" width="40" height="40" />
                      : (account?.name || user.name).trim().slice(0, 1).toUpperCase()}</span>
                    <div>
                      <p className="profile-user-name">{account?.name || user.name}</p>
                      <p className="profile-user-email">{user.email}</p>
                    </div>
                  </div>
                </>
              ) : (
                <h3>Profile</h3>
              )}
              <div className="profile-menu-list">
                {(["settings", "referrals"] as const).map(panel => (
                  panel === "referrals" && !billing ? null : (
                    <button key={panel} type="button" className="menu-link" role="menuitem"
                      aria-haspopup="dialog" onClick={() => {
                        setMenu(null);
                        setAccountPanel(panel);
                      }}>
                      <AccountIcon name={panel} />
                      {panel === "settings" ? "Settings" : "Referrals"}
                      {panel === "referrals" && billing && billing.referralMonthsEarned < billing.referralLimit && (
                        <span className="referral-badge">
                          {billing.referralLimit === 12 ? "Up to a year free" : `Up to ${billing.referralLimit} months free`}
                        </span>
                      )}
                      {panel === "settings" && billing?.reason === "trial" && (
                        <small>{billing.trialDaysLeft}d left</small>
                      )}
                    </button>
                  )
                ))}
                <Link href="/terms" className="menu-link" role="menuitem" onClick={() => setMenu(null)}><AccountIcon name="terms" /> Terms of Service</Link>
                <Link href="/privacy" className="menu-link" role="menuitem" onClick={() => setMenu(null)}><AccountIcon name="privacy" /> Privacy Policy</Link>
              </div>
              <div className="menu-signout-block">
                <button
                  type="button"
                  className="menu-link"
                  role="menuitem"
                  onClick={() => {
                    setMenu(null);
                    void navigateWithCurtain("/", "to-landing");
                  }}
                >
                  <AccountIcon name="home" /> Exit platform
                </button>
                {user && (
                  <button
                    type="button"
                    className="menu-link menu-signout"
                    role="menuitem"
                    onClick={() => void signOutAndReload()}
                  >
                    <AccountIcon name="logout" /> Sign out
                  </button>
                )}
              </div>
            </div>
          </div>{compactSectionHeader && wordmark}<div className="right">
            {user?.id && (
              <NotificationBell
                account={account}
                alerts={signalAlerts}
                open={notifOpen}
                onToggle={() => {
                  setMenu(null);
                  if (!notifOpen) signalAlerts.refresh();
                  setNotifOpen((prev) => !prev);
                }}
                onClose={() => setNotifOpen(false)}
                onOpenTicker={(tk) => openStock(tk)}
              />
            )}
            <button
              type="button"
              className="icon-btn"
              id="helpBtn"
              aria-label="View this page’s walkthrough"
              data-tooltip="View this page’s walkthrough"
              onClick={() => {
                setMenu(null);
                setNotifOpen(false);
                startWalkthrough(currentPageScope());
              }}
            >
              <HelpIcon />
            </button>
          </div></header>

        <div className={"layout" + (section === "home" || section === "simulation" || isStock ? " " + (isStock ? "stock" : section) : "") + (compactSectionHeader ? " compact-section" : "")} id="layout" data-home-boot={homeBoot && isHomeHub ? "true" : undefined} data-home-return={homeReturn && isHomeHub ? "true" : undefined}><nav className="sidenav" aria-label="Sections">
            <div className="sidenav-dock" id="navDock">
              <ul
                id="navList"
                data-active={!isStock}
                style={{ "--nav-index": navIndex } as CSSProperties}
              >
                {navItems.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      prefetch={false}
                      data-section={item.id}
                      aria-current={routeSection === item.id && !isStock ? "page" : undefined}
                      aria-label={item.label}
                      onClick={(event) => {
                        event.preventDefault();
                        goToSection(item);
                      }}
                    >
                      <span className="nav-icon" aria-hidden="true">{item.id === "holdings" ? <HoldingsIcon /> : item.icon}</span>
                      <span className="nav-label" aria-hidden="true">{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </nav><main className="center">
            <div className={isHomeHub ? "home-hero" : "home-hero-slot"}>
            <div className="search-dock">{!isStock && !compactSectionHeader && wordmark}<div className="search-wrap" ref={searchRef}>
              <div className="search-bar"><SearchIcon /><input
                  ref={inputRef}
                  id="searchInput"
                  type="search"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Search stocks: ticker or name"
                  aria-label="Search stocks"
                  aria-expanded={showSearchMenu}
                  aria-activedescendant={showSearchMenu && matches[activeIdx] ? "stock-search-result-" + activeIdx : undefined}
                  aria-controls="results"
                  role="combobox"
                  aria-autocomplete="list"
                  value={query}
                  onChange={(ev) => {
                    runSearch(ev.target.value);
                  }}
                  onFocus={(ev) => {
                    runSearch(ev.target.value);
                  }}
                  onClick={() => setResultsOpen(true)}
                  onKeyDown={onSearchKey}
                />
                {isHomeHub && user && (
                  <InvestLauncher
                    key={walkthrough.open ? "tour" : user.id}
                    ownerId={walkthrough.open ? "walkthrough" : user.id}
                    resume={walkthrough.open ? tourInvestResume : resumeInvest}
                    reveal={walkthrough.open || (watchlistReady && (watchlist.length === 0 || homeDigestSettled))}
                    onOpen={() => setResultsOpen(false)}
                    onOpenTicker={openStock}
                    onHoldings={openHoldings}
                  />
                )}
              </div>
              <div className={"results" + (showSearchMenu ? " open" : "")}
                data-recent={showRecentSearches && recentSearches.length > 0}
                inert={!showSearchMenu}>
                {showRecentSearches && recentSearches.length > 0 && (
                  <div className="search-recents-heading">
                    <span aria-hidden="true">Recently searched</span>
                    <button type="button" className="search-recents-clear" aria-label="Clear recently searched stocks"
                      onClick={clearRecentSearches}><span>Clear</span></button>
                  </div>
                )}
                <div id="results" role="listbox" aria-label={showRecentSearches ? "Recently searched" : "Search results"}>
                {showSearchMenu && matches.length === 0 && <div className="empty" role="status">{searchStatus}</div>}
                {(showSearchMenu || showRecentSearches) &&
                  matches.map(function (entry, i) {
                    const inList = watchlist.indexOf(entry[0]) !== -1;
                    return (
                      <div
                        key={entry[0]}
                        id={"stock-search-result-" + i}
                        role="option"
                        aria-selected={i === activeIdx}
                        className={"result-row" + (i === activeIdx ? " active" : "")}
                        onMouseMove={() => setActiveIdx(i)}
                      >
                        <button type="button" className="result-main" onClick={() => pickResult(entry[0])}>
                          <span className="tk">{entry[0]}</span>
                          <span className="nm">{entry[1]}</span>
                        </button>
                        {inList ? (
                          <span className="tag in">Watching</span>
                        ) : (
                          <button type="button" className="tag add" onClick={() => addResult(entry[0])}>
                            Add +
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div></div>
            <div className="watch-dock" ref={watchDockRef}>
              {(watchlistReady || walkthrough.open) && watchlist.length === 0 && isHomeHub ? (
                <button type="button" className="watch-create" onClick={createWatchlist}>
                  <span aria-hidden="true"><WatchlistIcon /></span>
                  <span>Create watchlist</span>
                </button>
              ) : null}
              {watchlist.length > 0 ? (
                <>
                  <div className="watch-strip" data-watch-motion="strip" role="group" aria-label="Stock shortcuts">
                    <div className="watch-row" id="watchRow" data-expanded={(expandable && expanded) || undefined}>
                      {watchShortcuts.slice(0, expandable ? 15 : 8).map((tk, index) => (
                        <div key={tk} data-watch-motion={tk} style={isHomeHub ? { "--watch-chip-index": index } as CSSProperties : undefined}
                          className={"watch-chip" + (tk === selected ? " selected" : "") + (index > 5 ? " mobile-watch-overflow" : "")}>
                          <span className="coin-wrap">
                            <button type="button" className="coin" title={expandable ? watchlistNames[tk] ?? nameOf(tk) : undefined} aria-label={"View " + tk + " (" + (watchlistNames[tk] ?? nameOf(tk)) + ")"} onClick={() => openStock(tk)}><BrandLogo tk={tk} /></button>
                          </span>
                          {!expandable && <span className="watch-tooltip" aria-hidden="true">{watchlistNames[tk] ?? nameOf(tk)}</span>}
                          <div className="ticker">{tk}</div>
                        </div>
                      ))}
                    </div>
                    {expandable ? (
                      <button type="button" className="list-tile" aria-label="Watchlist"
                        aria-controls="watchRow" aria-expanded={expanded}
                        onClick={() => {
                          document.getElementById("watchRow")?.scrollTo({ top: 0, behavior: "instant" });
                          setExpanded(open => !open);
                        }}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                          strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="m6 9 6 6 6-6" />
                        </svg>
                      </button>
                    ) : <Link
                      href="/watchlist"
                      prefetch={false}
                      className="list-tile"
                      aria-label="Watchlist"
                      onClick={(event) => {
                        event.preventDefault();
                        goToSection(NAV_ITEMS.find((item) => item.id === "watchlist")!);
                      }}
                    ><ListIcon /><span>Watchlist</span></Link>}
                  </div>
                </>
              ) : null}
              {isHomeHub && watchlist.length > 0 && (
                <div className="home-invest-actions">
                  <WatchlistDigestCard
                    sandbox={walkthrough.open}
                    onSettled={markHomeDigestSettled}
                    onOpenTicker={(tk) => openStock(tk)}
                    onOpenWatchlist={() => goToSection(NAV_ITEMS.find((item) => item.id === "watchlist")!)}
                  />
                </div>
              )}
            </div>
            </div>
            {isStock && selected && !stockNotFound ? (
              <div className="stock-overview">
                <div className="stock-overview-identity">
                  <div className="stock-overview-side stock-overview-info">
                    <CompanyDescriptionButton key={selected} ticker={selected} />
                  </div>
                  <h2 className="stock-identity">
                    <span className="stock-identity-logo" aria-hidden="true"><BrandLogo tk={selected} /></span>
                    <span className="stock-identity-text">
                      {companyNamePending
                        ? <strong className="stock-identity-placeholder" aria-hidden="true" />
                        : <strong>{selectedCompanyName}</strong>}
                      <span>{[selected, listingExchange(selected)].filter(Boolean).join(" | ")}</span>
                    </span>
                  </h2>
                </div>
                <StockWatchlistButton
                  key={selected}
                  added={selectedIsWatched}
                  disabled={(!watchlistReady || !selectedSnapshot) && !walkthrough.open}
                  onAdd={() => addToWatchlist(selected)}
                  onRemove={() => removeFromWatchlist(selected)}
                />
              </div>
            ) : null}
            {isStock && selected && !stockNotFound ? (
              <div className="stock-analysis-controls">
                <div className="stock-analysis-left-controls">
                  {user?.id && !walkthrough.open && <StockHoldingBadge key={user.id} ownerId={user.id} ticker={selected} />}
                  {showPeriodSwitch && <div ref={periodToggleRef} className="fundamental-period-toggle" role="group" aria-label="Fundamental reporting period">
                    <button type="button" aria-pressed={!quarterlyFundamentals} onClick={() => setQuarterlyTicker(null)}>TTM</button>
                    <button type="button" aria-pressed={quarterlyFundamentals} onClick={() => setQuarterlyTicker(selected)}>Quarterly</button>
                  </div>}
                  {showCurrencySwitch && <div className="fundamentals-currency-switch" data-currency={fundamentalsInUsd ? "usd" : "local"} role="group" aria-label="Fundamentals currency">
                    <button type="button" aria-pressed={!fundamentalsInUsd} data-tooltip={"Reported in " + fundamentalsCurrency}
                      onClick={() => chooseFundamentalsCurrency(false)}>Local currency</button>
                    <button type="button" aria-pressed={fundamentalsInUsd} onClick={() => chooseFundamentalsCurrency(true)}>USD</button>
                  </div>}
                </div>
                <div className="stock-analysis-switch" role="group" aria-label="Stock analysis"
                  aria-busy={checkingTabs}
                  data-analysis={stockAnalysis} data-advanced={showAdvanced} data-fund={isFund || undefined}>
                  <button type="button" aria-pressed={stockAnalysis === "graph"} onClick={() => selectAnalysis("graph")}>Graph Analysis</button>
                  {!isFund && <>
                    <button type="button" aria-pressed={stockAnalysis === "valuation"}
                      aria-disabled={Boolean(analysisUnavailableReason) || undefined}
                      data-tooltip={analysisUnavailableReason || undefined}
                      onPointerEnter={canUseCompanyAnalysis ? () => setValuationIntent(selected) : undefined}
                      onFocus={canUseCompanyAnalysis ? () => setValuationIntent(selected) : undefined}
                      onClick={canUseCompanyAnalysis ? () => selectAnalysis("valuation") : undefined}>Valuation</button>
                    <button type="button" aria-pressed={stockAnalysis === "fundamental"}
                      aria-disabled={Boolean(analysisUnavailableReason) || undefined}
                      data-tooltip={analysisUnavailableReason || undefined}
                      onPointerEnter={canUseCompanyAnalysis ? () => prefetchFundamentalSnapshot(selected) : undefined}
                      onFocus={canUseCompanyAnalysis ? () => prefetchFundamentalSnapshot(selected) : undefined}
                      onClick={canUseCompanyAnalysis ? () => selectAnalysis("fundamental") : undefined}>Fundamental</button>
                  </>}
                  {showAdvanced && <button type="button" disabled={checkingTabs} aria-pressed={stockAnalysis === "advanced"}
                    onPointerEnter={!isFund ? () => void import("@/components/AdvancedKpis").catch(() => {}) : undefined}
                    onClick={() => selectAnalysis("advanced")}>Advanced</button>}
                </div>
                {stockAnalysis === "fundamental" && !isFund && fullSnapshot?.preliminaryEarnings && (
                  <PendingFiling key={selected} ticker={selected} company={selectedCompanyName}
                    period={fullSnapshot.preliminaryEarnings.periodEnd} filed={fullSnapshot.fullFilingPublished} />
                )}
                {stockAnalysis === "graph" && (
                  <div className="stock-analysis-right-controls">
                    <button type="button" className="compare-launch" aria-haspopup="dialog" disabled={walkthrough.open}
                      onClick={() => setCompareTicker(selected)}>
                      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 6h14l-4-4M17 14H3l4 4" />
                      </svg>Compare
                    </button>
                    {user?.id && <SignalAlertButton
                      ticker={selected}
                      companyName={selectedCompanyName}
                      activeSignals={walkthrough.open ? [] : signalAlerts.getRule(selected)}
                      onSave={(signals) => {
                        if (walkthrough.open) return;
                        signalAlerts.setRule(selected, signals);
                        toast(
                          signals.length
                            ? `Alert saved for ${selected}`
                            : `Alert removed for ${selected}`,
                        );
                      }}
                    />}
                  </div>
                )}
              </div>
            ) : null}
            {/* Key stock vs panels only — do not remount on every learn/sim/watchlist hop. */}
            <div key={isStock ? "stock" : "panels"} className="section-stage">
              {watchlistFailed && (routeSection === "watchlist" || isHomeHub) && <p role="status">
                Could not load your watchlist. <button type="button" onClick={() => setWatchlistRetry(value => value + 1)}>Retry</button>
              </p>}
              {billingStatus === "error" && user?.id && (
                <p className="panel" role="alert">
                  Couldn’t confirm platform access.{" "}
                  <button type="button" onClick={() => setBillingRetry((value) => value + 1)}>
                    Retry
                  </button>
                </p>
              )}
              {isStock && selected && stockUnavailableScope ? (
                <StockUnavailable key={selected} ticker={selected} name={selectedCompanyName} scope={stockUnavailableScope}
                  autoOpen={!sessionLoading && !walkthrough.open && !onboardingPhase && (!billing || billing.hasAccess)}
                  allowAutoOpen={stockUnavailableScope === "graph" ? () => {
                    if (graphNotice.current.opened) return false;
                    graphNotice.current.opened = true;
                    return true;
                  } : undefined}
                  onSearch={() => inputRef.current?.focus()} />
              ) : isStock && selected ? (
                <>
                  {stockAnalysis === "graph" && <div className="stock-analysis-pane">
                    {compareTicker === selected && <StockComparison key={`${selected}:${isFund}`} ticker={selected} name={selectedCompanyName} isFund={isFund}
                      history={graphHistory} valuation={valuationHistories} metrics={advancedMetrics}
                      graphOnly={GRAPH_ONLY_COMPANIES} recent={recentSearches} onClose={() => setCompareTicker("")} />}
                    <StockDetail key={display.range} defaultRange={STOCK_RANGE_OPTIONS.find(range => range === display.range)} ticker={selected} isFund={isFund} etfOverview={etfOverview} snapshot={selectedSnapshot} snapshotLoading={selectedSnapshotLoading}
                      priceHistory={graphHistory} valuationHistories={valuationHistories} onRequestValuation={() => setValuationIntent(selected)} earnings={earnings?.ticker === selected ? earnings : undefined} />
                    {!isFund && (selectedSnapshot?.isFund === false || exchangeOf(selected) !== undefined) &&
                      <EdgarFilings key={selected} ticker={selected} onEarnings={setEarnings} />}
                  </div>}
                  {canUseCompanyAnalysis && stockAnalysis === "fundamental" &&
                    <div className="stock-analysis-pane">
                      <StockAnalysis mode="fundamental" selected={selected} snapshot={fullSnapshot}
                        loading={selectedSnapshotLoading} showUsd={fundamentalsInUsd} ratioState={fundamentalRatios} quarterlyView={quarterlyFundamentals} />
                    </div>}
                  {canUseCompanyAnalysis && stockAnalysis === "valuation" &&
                    <div className="stock-analysis-pane">
                      <StockAnalysis mode="valuation" selected={selected} snapshot={selectedSnapshot}
                        loading={selectedSnapshotLoading} valuationHistories={valuationHistories} />
                    </div>}
                  {stockAnalysis === "advanced" && (
                    <div className="stock-analysis-pane">
                      {isFund ? <EtfAdvanced key={selected} ticker={selected} overview={etfOverview}
                        onOpenTicker={(tk) => {
                          setStockReturnPath(pathname && /^\/home\/advanced\//i.test(pathname)
                            ? pathname
                            : "/home/advanced/" + encodeURIComponent(selected));
                          openStock(tk);
                        }} />
                        : advancedMetrics?.length ? <AdvancedKpis key={selected} ticker={selected} metrics={advancedMetrics} initialEarningsDates={kpiData?.earningsDates} sandbox={walkthrough.open} />
                        : <p className="panel" role="status">{kpis ? "KPI data unavailable." : "Loading Advanced data…"}</p>}
                    </div>
                  )}
                </>
              ) : (
                <SectionPanels
                  ownerId={user?.id}
                  investDraft={investPlan && investPlan.owner === user?.id && !walkthrough.open ? investPlan.draft : null}
                  onInvestDraftClose={() => setInvestPlan(null)}
                  section={routeSection}
                  selected={selected}
                  watchlist={watchlist}
                  onSelect={(tk) => {
                    // Strong Buys (and other panels) always open Graph Analysis.
                    setAnalysis("graph");
                    openStock(tk);
                  }}
                  onAdd={addToWatchlist}
                  onRemove={removeFromWatchlist}
                  onBacktest={(state) => {
                    setSim((prev) => ({
                      ...state,
                      range: prev.range,
                      benchmark: prev.benchmark,
                    }));
                    const simulation = NAV_ITEMS.find((item) => item.id === "simulation");
                    if (simulation) goToSection(simulation);
                    toast("Loaded your holdings into Simulation");
                  }}
                  picker={walkthrough.open ? {
                    // Demo lists only; nothing here reaches browser storage.
                    name: "Watchlist",
                    rename: () => true,
                    choices: [{ name: "Watchlist", count: watchlist.length }, { name: "Dividends", count: 3 }],
                    choose: () => true,
                  } : watchlistReady ? {
                    name: activeList?.name ?? lists.primaryName ?? "Watchlist",
                    rename: (old, name) => storeLists(old === (lists.primaryName ?? "Watchlist")
                      ? {...lists, primaryName:name}
                      : {...lists, active:lists.active === old ? name : lists.active,
                          items:lists.items.map(item => item.name === old ? {...item,name} : item)}),
                    choices: [{name:lists.primaryName ?? "Watchlist",count:primaryList.length}, ...lists.items.map(i=>({name:i.name,count:i.stocks.length}))],
                    choose: (name, create) => storeLists({...lists, active:name === (lists.primaryName ?? "Watchlist") ? "" : name,items:create ? [...lists.items,{name,stocks:[]}] : lists.items}),
                  } : undefined}
                  watchlistReady={watchlistReady}
                  signalAlerts={signalAlerts}
                  sim={sim}
                  onSim={setSim}
                  onOpenSimTicker={(tk) => openStock(tk)}
                  sandbox={walkthrough.open}
                />
              )}
            </div>
            {isStock ? <ResearchDisclaimer className="platform-page-disclaimer" compact /> : null}
          </main></div>
      </div>
      {walkthrough.open ? (
        <WalkthroughTour
          open={walkthrough.open}
          scope={walkthrough.scope}
          driver={walkthroughDriver}
          allowSkip={walkthrough.allowSkip}
          onClose={stopWalkthrough}
          showLearn={showLearn}
        />
      ) : null}
      {billing && !billing.hasAccess ? (
        <PaywallGate billing={billing} userEmail={user?.email} />
      ) : null}
      {accountPanel ? (
        <BillingModal
          billing={billing}
          panel={accountPanel}
          account={account}
          onAccount={setAccount}
          display={display}
          systemTheme={systemTheme}
          onDisplay={next => {
            setDisplay(next);
            try { localStorage.setItem("intrisal-display", JSON.stringify(next)); } catch {}
          }}
          experience={experience}
          onExperience={saveExperience}
          theme={themeChoice}
          onThemeChange={chooseTheme}
          onClose={() => {
            setAccountPanel(null);
            document.getElementById("profileBtn")?.focus();
          }}
          onBillingChange={setBilling}
        />
      ) : null}
      {!walkthrough.open && onboardingPhase && (setupDemo || !billing || billing.hasAccess) ? (
        <OnboardingModal
          phase={onboardingPhase}
          theme={setupDemo?.theme ?? themeChoice}
          onThemeChange={(theme) => {
            if (setupDemo) setSetupDemo({ ...setupDemo, theme });
            else chooseTheme(theme);
          }}
          onContinue={() => {
            const next = onboardingPhase === "help" ? "holdings" : "experience";
            setOnboardingPhase(next);
            rememberOnboarding(next);
          }}
          onSelectExperience={handleSelectExperience}
          userName={user?.name}
          onSelectWalkthrough={handleSelectWalkthrough}
          onSelectHoldingsImport={(choice) => {
            if (!setupDemo && !setupHoldings.current) {
              setSetupHoldingsNote(setupHoldingsNote || "Holdings are still opening. Try again in a moment, or skip for now.");
              return;
            }
            setSetupImport(choice);
          }}
          onSkipHoldings={continueAfterHoldings}
          holdingsNote={setupHoldingsNote}
          onDismissWelcome={dismissOnboardingWelcome}
        />
      ) : null}
      {onboardingPhase === "holdings" && setupImport ? (
        <HoldingsImportDialog
          existing={setupPositions}
          intent={setupImport}
          onClose={() => setSetupImport(null)}
          onConfirm={async (next, meta) => {
            if (setupDemo) {
              continueAfterHoldings();
              return;
            }
            const opened = setupHoldings.current;
            if (!opened) throw new Error("Holdings could not be saved.");
            const saved = await saveOpenedHoldings(opened, next);
            setupHoldings.current = saved;
            setSetupPositions(saved.positions);
            try {
              await fetch("/api/holdings/imports", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  source: meta.source,
                  broker: meta.broker,
                  rowCount: meta.rowCount,
                  importedCount: meta.importedCount,
                  skippedCount: meta.skippedCount,
                  warnedCount: meta.warnedCount,
                  mode: meta.mode,
                }),
              });
            } catch {
              /* Portfolio save already succeeded; metadata is best-effort. */
            }
            continueAfterHoldings();
          }}
        />
      ) : null}
      <div className={"toast" + (notice?.visible ? " show" : "")} id="toast" role="status">
        <span aria-hidden={!notice?.visible}>{notice?.message}</span>
      </div>
    </>
  );
}
