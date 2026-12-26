"use client";

import { useState } from "react";
import { HoldingsSetup } from "@/components/HoldingsSetup";
import { HoldingsImportDialog } from "@/components/HoldingsImport";
import "@/components/holdings.css";

export default function Preview({ initialView }: { initialView: "setup" | "picker" }) {
  const [light, setLight] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [view, setView] = useState<"setup" | "empty" | "picker">(initialView);
  return <main data-theme={light ? "light" : "dark"} style={{
    minHeight: "100dvh", padding: "32px 14px", textAlign: "center",
    display: "grid", gridTemplateRows: "1fr auto 1fr",
    background: light ? "#f9f6ef" : "#030711", color: light ? "#21221f" : "#fffaf0"
  }}>
    <div>
    <p>Local preview only. Nothing is saved.</p>
    <nav aria-label="Preview controls" style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap" }}>
      <button onClick={() => setView("setup")}>Begin setup</button>
      <button onClick={() => setView("empty")}>Empty holdings</button>
      <button onClick={() => setView("picker")}>Stock picker</button>
      <button onClick={() => setLight(!light)}>{light ? "Dark" : "Light"} mode</button>
    </nav>
    </div>
    {view !== "setup" && <article className="hold-entry" style={{ marginBlock: 0 }}>
      <HoldingsSetup key={view} skipped={view !== "picker"} saving={false}
        watchlist={["AMZN", "MSFT", "META"]} onBegin={() => setView("setup")}
        onSkip={() => setView("empty")}
        onImport={() => setImportOpen(true)} onSave={() => setView("empty")} />
    </article>}
    {importOpen && <HoldingsImportDialog existing={[]} onClose={() => setImportOpen(false)}
      onConfirm={() => setImportOpen(false)} />}
  </main>;
}
