"use client";

import { useState } from "react";
import { HoldingsSetup } from "@/components/HoldingsSetup";
import { HoldingsStorageDialog } from "@/components/HoldingsStorageDialog";
import "@/components/holdings.css";

// Placeholder for the unlock UI only. No account storage or vault writes.
const sealed = { iv: "", ciphertext: "" };
const demoVault = { revision: "demo", envelope: { version: 1 as const, salt: "", wrappedKey: sealed, portfolio: sealed } };

export default function Preview() {
  const [light, setLight] = useState(false);
  const [view, setView] = useState<"locked" | "unlock" | "setup" | "empty" | "picker">("locked");
  const picker = () => setView("picker");
  const locked = view === "locked" || view === "unlock";
  return <main data-theme={light ? "light" : "dark"} style={{
    minHeight: "100dvh", padding: "32px 14px", textAlign: "center",
    background: light ? "#f9f6ef" : "#030711", color: light ? "#21221f" : "#fffaf0"
  }}>
    <p>Local preview only. Use a test password. Nothing is saved.</p>
    <nav aria-label="Preview controls" style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap" }}>
      <button onClick={() => setView("locked")}>Locked</button>
      <button onClick={() => setView("setup")}>Begin setup</button>
      <button onClick={picker}>Stock picker</button>
      <button onClick={() => setLight(!light)}>{light ? "Dark" : "Light"} mode</button>
    </nav>
    <article className="hold-entry">
      <HoldingsSetup key={view} locked={locked} skipped={view !== "picker"} saving={false}
        watchlist={["AMZN", "MSFT", "META"]} onBegin={() => setView(locked ? "unlock" : "setup")}
        onSkip={() => setView("empty")} onCash={() => setView("empty")} onSave={() => setView("locked")} />
    </article>
    {(view === "setup" || view === "unlock") && <HoldingsStorageDialog ownerId="preview"
      initialVault={locked ? demoVault : null} onLocal={picker} onFindVault={async () => null}
      onCreate={async () => picker} onUnlock={async () => picker}
      onClose={() => setView(locked ? "locked" : "empty")} />}
  </main>;
}
