"use client";

import { useEffect, useState } from "react";
import Holdings from "@/components/Holdings";
import { HoldingsSetup } from "@/components/HoldingsSetup";
import { HoldingsImportDialog } from "@/components/HoldingsImport";
import "@/components/holdings.css";

const previewQuotes = {
  quotes: {
    NVDA: { ticker: "NVDA", price: 138.25, change: 1.2, date: "2026-12-30", source: "marketstack" as const },
    MSFT: { ticker: "MSFT", price: 428.4, change: -0.8, date: "2026-12-30", source: "marketstack" as const },
    GOOG: { ticker: "GOOG", price: 176.1, change: 0.6, date: "2026-12-30", source: "marketstack" as const },
    AAPL: { ticker: "AAPL", price: 229.8, change: 0.4, date: "2026-12-30", source: "marketstack" as const },
  },
  names: {
    NVDA: "NVIDIA Corporation",
    MSFT: "Microsoft Corporation",
    GOOG: "Alphabet Inc.",
    AAPL: "Apple Inc.",
  },
  signals: {
    NVDA: { signal: "Buy", caution: false },
    MSFT: { signal: "Hold", caution: false },
    GOOG: { signal: "Buy", caution: false },
    AAPL: { signal: "Hold", caution: false },
  },
  adjustedPe: { NVDA: 32.4, MSFT: 28.1, GOOG: 22.6, AAPL: 27.9 },
};

function installPreviewMarket() {
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/api/market/holdings-quotes")) {
      return new Response(JSON.stringify(previewQuotes), { headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/api/market/usd-cad")) {
      return new Response(JSON.stringify({ cadPerUsd: 1.36, date: "2026-12-30" }), { headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/api/signals/disruption")) {
      return new Response(JSON.stringify({ tag: null, rubricVersion: null, sensitivityData: { benchmark: "SPY", beta: 1.1 } }), {
        headers: { "Content-Type": "application/json" },
      });
    }
    return original(input, init);
  };
  return () => { window.fetch = original; };
}

export default function Preview({ initialView }: { initialView: "setup" | "picker" | "portfolio" }) {
  const [light, setLight] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [view, setView] = useState<"setup" | "empty" | "picker" | "portfolio">(initialView);
  const [ready, setReady] = useState(initialView !== "portfolio");
  useEffect(() => {
    if (view !== "portfolio") return;
    const restore = installPreviewMarket();
    setReady(true);
    return restore;
  }, [view]);
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
  }, [light]);
  return <main data-theme={light ? "light" : "dark"} style={{
    minHeight: "100dvh", padding: view === "portfolio" ? "16px 12px 96px" : "32px 14px", textAlign: view === "portfolio" ? "start" : "center",
    display: view === "portfolio" ? "block" : "grid", gridTemplateRows: view === "portfolio" ? undefined : "1fr auto 1fr",
    background: light ? "#f9f6ef" : "#030711", color: light ? "#21221f" : "#fffaf0",
    fontFamily: "var(--font-display), system-ui, sans-serif",
  }}>
    <div>
    <p>Local preview only. Nothing is saved.</p>
    <nav aria-label="Preview controls" style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap" }}>
      <button onClick={() => setView("setup")}>Begin setup</button>
      <button onClick={() => setView("empty")}>Empty holdings</button>
      <button onClick={() => setView("picker")}>Stock picker</button>
      <button onClick={() => { setReady(false); setView("portfolio"); }}>Portfolio</button>
      <button onClick={() => setLight(!light)}>{light ? "Dark" : "Light"} mode</button>
    </nav>
    </div>
    {view === "portfolio" && ready && <div id="holdings-view" style={{ maxWidth: 1180, margin: "16px auto 0" }}>
      <Holdings
        sandbox
        ownerId="sandbox"
        watchlist={["NVDA", "MSFT", "GOOG", "AAPL", "AMZN"]}
        watchlistReady
        onSelect={() => {}}
        onBacktest={() => {}}
      />
    </div>}
    {view !== "setup" && view !== "portfolio" && <article className="hold-entry" style={{ marginBlock: 0 }}>
      <HoldingsSetup key={view} skipped={view !== "picker"} saving={false}
        watchlist={["AMZN", "MSFT", "META"]} onBegin={() => setView("setup")}
        onSkip={() => setView("empty")}
        onImport={() => setImportOpen(true)} onSave={() => setView("empty")} />
    </article>}
    {importOpen && <HoldingsImportDialog existing={[]} onClose={() => setImportOpen(false)}
      onConfirm={() => setImportOpen(false)} />}
  </main>;
}
