"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { prepareHoldingsKey } from "@/lib/holdingsCrypto";
import type { HoldingsVault } from "@/lib/holdingsEnvelope";

export type PreparedHoldingsKey = Awaited<ReturnType<typeof prepareHoldingsKey>>;

export function HoldingsStorageDialog({ ownerId, initialVault, onLocal, onFindVault, onCreate, onUnlock, onClose }: {
  ownerId: string;
  initialVault: HoldingsVault | null;
  onLocal: () => void;
  onFindVault: () => Promise<HoldingsVault | null>;
  onCreate: (prepared: PreparedHoldingsKey) => Promise<void>;
  onUnlock: (vault: HoldingsVault, secret: string, recovery: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [step, setStep] = useState<"choice" | "setup" | "recovery" | "unlock">(initialVault ? "unlock" : "choice");
  const [secret, setSecret] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [prepared, setPrepared] = useState<PreparedHoldingsKey | null>(null);
  const [savedKey, setSavedKey] = useState(false);
  const [vault, setVault] = useState(initialVault);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError(error instanceof DOMException ? fallback : error instanceof Error ? error.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  function chooseSync() {
    void run(async () => {
      const existing = await onFindVault();
      setVault(existing);
      setStep(existing ? "unlock" : "setup");
    }, "Encrypted sync could not be opened.");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (step === "setup") {
      if (secret !== confirmation) { setError("The passphrases don’t match."); return; }
      void run(async () => {
        setPrepared(await prepareHoldingsKey(secret, ownerId));
        setSecret("");
        setConfirmation("");
        setStep("recovery");
      }, "This browser could not create a portfolio key.");
    } else if (step === "recovery" && prepared && savedKey) {
      void run(() => onCreate(prepared), "Could not start encrypted sync.");
    } else if (step === "unlock" && vault) {
      void run(() => onUnlock(vault, secret, useRecovery), "Could not unlock holdings with that key.");
    }
  }

  return <dialog ref={dialog} className="hold-storage-dialog" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h3 id={title}>{step === "choice" ? "How should your holdings be stored?"
      : step === "setup" ? "Create a portfolio passphrase"
      : step === "recovery" ? "Save your recovery key" : "Unlock encrypted holdings"}</h3>
    {step === "choice" ? <div className="hold-storage-choices">
      <button type="button" disabled={busy} onClick={onLocal}>
        <strong>Local only</strong><small>Keep this portfolio in this browser. Clearing browser data can remove it.</small>
      </button>
      <button type="button" disabled={busy} onClick={chooseSync}>
        <strong>Encrypted sync</strong><small>Access holdings on other devices with a portfolio passphrase. Intrisal can’t decrypt the stored portfolio.</small>
      </button>
      <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
    </div> : <form onSubmit={submit} className="hold-storage-choices">
      {step === "setup" && <>
        <p>Use a separate passphrase with at least 16 characters. A few random words or a password manager can help.</p>
        <label>Portfolio passphrase<input type="password" autoComplete="new-password" minLength={16} maxLength={256}
          required value={secret} onChange={event => setSecret(event.target.value)} /></label>
        <label>Confirm passphrase<input type="password" autoComplete="new-password" minLength={16} maxLength={256}
          required value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
      </>}
      {step === "recovery" && prepared && <>
        <p>Keep this key somewhere safe, such as a password manager. If you lose both the key and your passphrase, Intrisal can’t recover your holdings.</p>
        <code className="hold-recovery-key" translate="no">{prepared.recoveryKey}</code>
        <label className="hold-key-confirm"><input type="checkbox" required checked={savedKey}
          onChange={event => setSavedKey(event.target.checked)} /> I saved my recovery key</label>
      </>}
      {step === "unlock" && <>
        <label>{useRecovery ? "Recovery key" : "Portfolio passphrase"}
          <input autoFocus required type="password" autoComplete="off" maxLength={256} value={secret}
            onChange={event => setSecret(event.target.value)} /></label>
        <button type="button" disabled={busy} onClick={() => { setUseRecovery(!useRecovery); setSecret(""); setError(""); }}>
          {useRecovery ? "Use portfolio passphrase" : "Use recovery key"}
        </button>
      </>}
      <div className="hold-storage-actions">
        <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="hold-add-button" disabled={busy || (step === "recovery" && !savedKey)}>
          {busy ? "Working…" : step === "unlock" ? "Unlock" : step === "setup" ? "Continue" : "Start encrypted sync"}
        </button>
      </div>
    </form>}
    {error && <p role="alert">{error}</p>}
  </dialog>;
}
