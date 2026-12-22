"use client";

import { useState } from "react";
import { HoldingsSetup } from "@/components/HoldingsSetup";
import { HoldingsImportDialog } from "@/components/HoldingsImport";
import { HoldingsStorageDialog } from "@/components/HoldingsStorageDialog";
import "@/components/holdings.css";

// Placeholder for the unlock UI only. No account storage or vault writes.
const sealed = { iv: "", ciphertext: "" };
const demoVault = { revision: "demo", envelope: { version: 1 as const, salt: "", wrappedKey: sealed, portfolio: sealed } };

export default function Preview({ initialView }: { initialView: "locked" | "setup" }) {
  const [light, setLight] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [view, setView] = useState<"locked" | "unlock" | "setup" | "empty" | "picker">(initialView);
  const picker = () => setView("picker");
  const locked = view === "locked" || view === "unlock";
  return <main data-theme={light ? "light" : "dark"} style={{
    minHeight: "100dvh", padding: "32px 14px", textAlign: "center",
    display: "grid", gridTemplateRows: "1fr auto 1fr",
    background: light ? "#f9f6ef" : "#030711", color: light ? "#21221f" : "#fffaf0"
  }}>
    <div>
    <p>Local preview only. Use a test password. Nothing is saved.</p>
    <nav aria-label="Preview controls" style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap" }}>
      <button onClick={() => setView("locked")}>Locked</button>
      <button onClick={() => setView("setup")}>Begin setup</button>
      <button onClick={() => setView("empty")}>Empty holdings</button>
      <button onClick={picker}>Stock picker</button>
      <button onClick={() => setLight(!light)}>{light ? "Dark" : "Light"} mode</button>
    </nav>
    </div>
    {view !== "setup" && <article className="hold-entry" style={{ marginBlock: 0 }}>
      <HoldingsSetup key={view} locked={locked} skipped={view !== "picker"} saving={false}
        watchlist={["AMZN", "MSFT", "META"]} onBegin={() => setView(locked ? "unlock" : "setup")}
        onSkip={() => setView("empty")}
        onImport={() => setImportOpen(true)} onSave={() => setView("locked")} />
    </article>}
    {(view === "setup" || view === "unlock") && <HoldingsStorageDialog ownerId="preview"
      initialVault={locked ? demoVault : null} onFindVault={async () => null}
      onCreate={async () => picker} onUnlock={async () => picker}
      onClose={() => setView(locked ? "locked" : "empty")} />}
    {importOpen && <HoldingsImportDialog existing={[]} onClose={() => setImportOpen(false)}
      onConfirm={() => setImportOpen(false)} />}
  </main>;
}
