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
  const [showSecret, setShowSecret] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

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
      const password = secret.trim();
      const confirmed = confirmation.trim();
      if (!password || !confirmed) {
        setError("Enter and confirm your password.");
        return;
      }
      if (password !== confirmed) {
        setError("The passwords don’t match.");
        return;
      }
      void run(async () => {
        setPrepared(await prepareHoldingsKey(password, ownerId));
        setSecret("");
        setConfirmation("");
        setStep("recovery");
      }, "This browser could not create a portfolio key.");
    } else if (step === "recovery" && prepared && savedKey) {
      void run(() => onCreate(prepared), "Could not start encrypted sync.");
    } else if (step === "unlock" && vault) {
      if (!secret.trim()) {
        setError("Enter your password or recovery key.");
        return;
      }
      void run(() => onUnlock(vault, secret, useRecovery), "Could not unlock holdings with that key.");
    }
  }

  const setupReady = secret.trim().length > 0 && confirmation.trim().length > 0 && secret === confirmation;
  const unlockReady = secret.trim().length > 0;

  return <dialog ref={dialog} className="hold-storage-dialog" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h3 id={title}>{step === "choice" ? "How should your holdings be stored?"
      : step === "setup" ? "Create a holdings password"
      : step === "recovery" ? "Save your recovery key" : "Unlock encrypted holdings"}</h3>
    {step === "choice" ? <div className="hold-storage-choices">
      <button type="button" disabled={busy} onClick={onLocal}>
        <strong>Local only</strong><small>Keep this portfolio in this browser. Clearing browser data can remove it.</small>
      </button>
      <button type="button" disabled={busy} onClick={chooseSync}>
        <strong>Encrypted sync</strong><small>Access holdings on other devices with a portfolio password. Intrisal can’t decrypt the stored portfolio.</small>
      </button>
      <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
    </div> : <form onSubmit={submit} className="hold-storage-choices">
      {step === "setup" && <>
        <label>Password
          <span className="hold-password-field">
            <input type={showSecret ? "text" : "password"} autoComplete="new-password" maxLength={256}
              required value={secret} onChange={event => { setSecret(event.target.value); setError(""); }} />
            <button type="button" className="hold-password-toggle" aria-label={showSecret ? "Hide password" : "Show password"}
              aria-pressed={showSecret} onClick={() => setShowSecret(visible => !visible)}>
              <PasswordEye open={showSecret} />
            </button>
          </span>
        </label>
        <label>Confirm password
          <span className="hold-password-field">
            <input type={showConfirm ? "text" : "password"} autoComplete="new-password" maxLength={256}
              required value={confirmation} onChange={event => { setConfirmation(event.target.value); setError(""); }} />
            <button type="button" className="hold-password-toggle" aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
              aria-pressed={showConfirm} onClick={() => setShowConfirm(visible => !visible)}>
              <PasswordEye open={showConfirm} />
            </button>
          </span>
        </label>
      </>}
      {step === "recovery" && prepared && <>
        <p>Keep this key somewhere safe, such as a password manager. If you lose both the key and your password, Intrisal can’t recover your holdings.</p>
        <code className="hold-recovery-key" translate="no">{prepared.recoveryKey}</code>
        <label className="hold-key-confirm"><input type="checkbox" required checked={savedKey}
          onChange={event => setSavedKey(event.target.checked)} /> I saved my recovery key</label>
      </>}
      {step === "unlock" && <>
        <label>{useRecovery ? "Recovery key" : "Password"}
          <input autoFocus required type="password" autoComplete="off" maxLength={256} value={secret}
            onChange={event => { setSecret(event.target.value); setError(""); }} /></label>
        <button type="button" disabled={busy} onClick={() => { setUseRecovery(!useRecovery); setSecret(""); setError(""); }}>
          {useRecovery ? "Use password" : "Use recovery key"}
        </button>
      </>}
      <div className="hold-storage-actions">
        <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="hold-add-button" aria-disabled={step === "recovery" && !savedKey}
          disabled={busy
            || (step === "setup" && !setupReady)
            || (step === "unlock" && !unlockReady)
            || (step === "recovery" && !savedKey)}>
          {busy ? "Working…" : step === "unlock" ? "Unlock" : step === "setup" ? "Continue" : "Start encrypted sync"}
        </button>
      </div>
    </form>}
    {error && <p role="alert">{error}</p>}
  </dialog>;
}

function PasswordEye({ open }: { open: boolean }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="2.75" />
    {!open && <path d="M4 4l16 16" />}
  </svg>;
}
