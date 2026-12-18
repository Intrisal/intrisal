"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { headline, sans } from "./landing/publicFonts";
import { HoldingsLockIcon } from "./HoldingsVaultMotion";
import { prepareHoldingsKey } from "@/lib/holdingsCrypto";
import type { HoldingsVault } from "@/lib/holdingsEnvelope";

type StorageStep = "choice" | "setup" | "recovery" | "unlock";

export type PreparedHoldingsKey = Awaited<ReturnType<typeof prepareHoldingsKey>>;

export function HoldingsStorageDialog({ ownerId, initialVault, onLocal, onFindVault, onCreate, onUnlock, onClose }: {
  ownerId: string;
  initialVault: HoldingsVault | null;
  onLocal: () => void;
  onFindVault: () => Promise<HoldingsVault | null>;
  onCreate: (prepared: PreparedHoldingsKey) => Promise<(() => void) | undefined>;
  onUnlock: (vault: HoldingsVault, secret: string, recovery: boolean) => Promise<(() => void) | undefined>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const description = useId();
  const closeTimer = useRef<number | null>(null);
  const unlockTimer = useRef<number | null>(null);
  const exitAction = useRef<(() => void) | null>(null);
  const stepFrame = useRef<HTMLDivElement>(null);
  const previousHeight = useRef<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState<StorageStep>(initialVault ? "unlock" : "choice");
  const [secret, setSecret] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [prepared, setPrepared] = useState<PreparedHoldingsKey | null>(null);
  const [savedKey, setSavedKey] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [vault, setVault] = useState(initialVault);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [unlockSucceeded, setUnlockSucceeded] = useState(false);
  const [error, setError] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      if (unlockTimer.current !== null) window.clearTimeout(unlockTimer.current);
      element?.close();
    };
  }, []);

  function goToStep(next: StorageStep) {
    previousHeight.current = stepFrame.current?.getBoundingClientRect().height ?? null;
    setStep(next);
  }

  useLayoutEffect(() => {
    const frame = stepFrame.current;
    const from = previousHeight.current;
    previousHeight.current = null;
    if (!frame || from === null) return;

    heading.current?.focus({ preventScroll: true });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = frame.getBoundingClientRect().height;
    const resize = frame.animate(
      [{ height: from + "px", overflow: "clip" }, { height: to + "px", overflow: "clip" }],
      { duration: 300, easing: "cubic-bezier(.2, .75, .25, 1)" },
    );
    return () => resize.cancel();
  }, [step]);

  function completeExit() {
    const finish = exitAction.current;
    if (!finish) return;
    exitAction.current = null;
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    finish();
  }

  function fadeOut(finish: () => void) {
    if (exitAction.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    exitAction.current = finish;
    setClosing(true);
    // Fall back if the browser interrupts the exit animation.
    closeTimer.current = window.setTimeout(completeExit, 450);
  }

  function cancel() {
    if (busy || unlockSucceeded || closeTimer.current !== null) return;
    fadeOut(onClose);
  }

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
      goToStep(existing ? "unlock" : "setup");
    }, "Encrypted sync could not be opened.");
  }

  async function copyRecoveryKey() {
    if (!prepared || busy || closing) return;
    try {
      await navigator.clipboard.writeText(prepared.recoveryKey);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || closing || unlockSucceeded) return;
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
        goToStep("recovery");
      }, "This browser could not create a portfolio key.");
    } else if (step === "recovery" && prepared && savedKey) {
      void run(async () => {
        const finish = await onCreate(prepared);
        if (finish) fadeOut(finish);
      }, "Could not start encrypted sync.");
    } else if (step === "unlock" && vault) {
      if (!secret.trim()) {
        setError("Enter your password or recovery key.");
        return;
      }
      void run(async () => {
        const finish = await onUnlock(vault, secret, useRecovery);
        if (!finish) return;
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          finish();
          return;
        }
        setSecret("");
        setUnlockSucceeded(true);
        unlockTimer.current = window.setTimeout(() => fadeOut(finish), 670);
      }, "Could not unlock holdings with that key.");
    }
  }

  const setupReady = secret.trim().length > 0 && confirmation.trim().length > 0 && secret === confirmation;
  const unlockReady = secret.trim().length > 0;

  return <dialog ref={dialog}
    className={`${headline.variable} ${sans.variable} hold-storage-dialog hold-vault-dialog hold-storage-design${step === "unlock" ? " is-unlock" : ""}${unlockSucceeded ? " is-unlocked" : ""}${closing ? " is-closing" : ""}`}
    aria-labelledby={title} aria-describedby={step === "unlock" && !unlockSucceeded ? description : undefined}
    onAnimationEnd={event => {
      if (closing && event.target === event.currentTarget && event.animationName === "hold-vault-dialog-exit") {
        completeExit();
      }
    }}
    onCancel={event => { event.preventDefault(); cancel(); }}>
    <div ref={stepFrame}>
    <div key={step} className="hold-setup-step" data-storage-step={step}>
    <header className="hold-vault-heading">
      {step === "unlock" && <span className="hold-vault-emblem"><HoldingsLockIcon /></span>}
      <h3 id={title} ref={heading} tabIndex={-1}>{step === "choice" ? <>Store your <em>holdings.</em></>
        : step === "setup" ? "Create a holdings password"
        : step === "recovery" ? "Save your recovery key" : unlockSucceeded ? "Holdings unlocked" : "Unlock encrypted holdings"}</h3>
      {step === "unlock" && <p id={description}>Enter your portfolio password or recovery key to open your holdings.</p>}
    </header>
    {step === "choice" ? <div className="hold-storage-choices">
      <button type="button" disabled={busy || closing} onClick={chooseSync}>
        <strong>Encrypted sync <span>Recommended</span></strong>
        <small>Access your portfolio across devices with a separate password and recovery key.</small>
      </button>
      <button type="button" disabled={busy || closing} onClick={() => fadeOut(onLocal)}>
        <strong>Local only</strong><small>Save on this browser without a password. Clearing browser data can erase your holdings.</small>
      </button>
      <button type="button" disabled={busy || closing} onClick={cancel}>Skip for now</button>
    </div> : <form onSubmit={submit} className="hold-storage-choices" inert={unlockSucceeded}>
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
        <div className="hold-recovery-key">
          <code translate="no">{prepared.recoveryKey}</code>
          <button type="button" className="hold-copy-key" disabled={busy || closing} onClick={copyRecoveryKey}>
            Copy recovery key
          </button>
        </div>
        {copyStatus !== "idle" && <p className="hold-copy-status" role="status">
          {copyStatus === "copied" ? "Recovery key copied." : "Could not copy the recovery key. Try again or write it down."}
        </p>}
        <label className="hold-key-confirm"><input type="checkbox" required checked={savedKey}
          onChange={event => setSavedKey(event.target.checked)} /> I saved my recovery key</label>
      </>}
      {step === "unlock" && <>
        <label>{useRecovery ? "Recovery key" : "Password"}
          <input autoFocus required type="password" autoComplete="off" maxLength={256} value={secret}
            onChange={event => { setSecret(event.target.value); setError(""); }} /></label>
        <button type="button" className="hold-vault-recovery" disabled={busy || closing}
          onClick={() => { setUseRecovery(!useRecovery); setSecret(""); setError(""); }}>
          {useRecovery ? "Use password" : "Use recovery key"}
        </button>
      </>}
      <div className="hold-storage-actions">
        <button type="button" disabled={busy || closing} onClick={cancel}>Cancel</button>
        <button type="submit" className="hold-add-button" aria-disabled={step === "recovery" && !savedKey}
          disabled={busy || closing
            || (step === "setup" && !setupReady)
            || (step === "unlock" && !unlockReady)
            || (step === "recovery" && !savedKey)}>
          {busy ? (step === "unlock" ? "Unlocking…" : "Working…") : step === "unlock" ? "Unlock holdings" : step === "setup" ? "Continue" : "Start encrypted sync"}
        </button>
      </div>
    </form>}
    {error && <p role="alert">{error}</p>}
    </div>
    </div>
  </dialog>;
}

function PasswordEye({ open }: { open: boolean }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="2.75" />
    {!open && <path d="M4 4l16 16" />}
  </svg>;
}
