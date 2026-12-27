"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { headline, sans } from "./landing/publicFonts";
import styles from "./OnboardingModal.module.css";
import { HelpIcon } from "@/components/Icons";

export type WalkthroughPreference = "quick" | "detailed";
export type InvestorExperience = "beginner" | "experienced";
export type OnboardingPhase = "appearance" | "experience" | "help" | "holdings" | "choose" | "welcome";
export type HoldingsImportChoice = "csv" | "screenshot";

const EXPERIENCE_OPTIONS = [
  {
    id: "beginner",
    title: "Beginner investor",
    description: "Build your investing knowledge with guided lessons in Learn.",
    icon: "M12 6c-3-2-6-2-9-1v13c3-1 6-1 9 1m0-13c3-2 6-2 9-1v13c-3-1-6-1-9 1m0-13v13",
  },
  {
    id: "experienced",
    title: "Experienced investor",
    description: "Focus on market research, analysis and portfolio tools.",
    icon: "M3 3v18h18M7 15l4-4 4 3 5-7m-5 0h5v5",
  },
] as const;

const HOLDINGS_OPTIONS = [
  {
    id: "screenshot",
    title: "Upload screenshot",
    description: "Read a brokerage screenshot on this device, then review the rows.",
    icon: "M4 7h3l2-2h6l2 2h3v12H4V7Zm8 9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z",
  },
  {
    id: "csv",
    title: "Import CSV",
    description: "Use a table with ticker and shares. You can review every row before it is saved.",
    icon: "M7 3h7l5 5v13H7V3Zm7 0v5h5M9 13h6M9 17h6",
  },
] as const;

const WALKTHROUGH_OPTIONS = [
  {
    id: "quick",
    title: "Quick walkthrough",
    description: "See the essentials in six short steps.",
    icon: "M13 2 4 14h7l-1 8 10-12h-7l1-8Z",
  },
  {
    id: "detailed",
    title: "Detailed walkthrough",
    description: "See how each feature works with guided examples.",
    icon: "M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5",
  },
] as const;

function Arrow() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M4 12h16m-6-6 6 6-6 6" />
    </svg>
  );
}

export function OnboardingModal({
  phase,
  theme,
  onThemeChange,
  onContinue,
  onSelectExperience,
  userName,
  onSelectWalkthrough,
  onSelectHoldingsImport,
  onSkipHoldings,
  holdingsNote,
  onDismissWelcome,
}: {
  phase: OnboardingPhase;
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
  onContinue: () => void;
  onSelectExperience: (experience: InvestorExperience) => void;
  userName?: string | null;
  onSelectWalkthrough: (preference: WalkthroughPreference) => void;
  onSelectHoldingsImport: (choice: HoldingsImportChoice) => void;
  onSkipHoldings: () => void;
  holdingsNote?: string | null;
  onDismissWelcome: () => void;
}) {
  const firstName = userName?.trim().split(/\s+/)[0] || "";

  const dialog = useRef<HTMLDialogElement>(null);
  const helpSource = useRef<HTMLSpanElement>(null);
  const helpCorner = useRef<HTMLSpanElement>(null);
  const [helpSeconds, setHelpSeconds] = useState(3);

  useEffect(() => {
    if (phase !== "help") {
      setHelpSeconds(3);
      return;
    }
    const timers = [1, 2, 3].map(elapsed =>
      window.setTimeout(() => setHelpSeconds(3 - elapsed), elapsed * 1000));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [phase]);

  useLayoutEffect(() => {
    const source = helpSource.current;
    const corner = helpCorner.current;
    if (phase !== "help" || !source || !corner || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const start = source.getBoundingClientRect();
    const end = corner.getBoundingClientRect();
    const dx = start.left + start.width / 2 - end.left - end.width / 2;
    const dy = start.top + start.height / 2 - end.top - end.height / 2;
    const flight = corner.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(.85)`, opacity: 0 },
      { transform: `translate(${dx * .65}px, ${dy * .9}px) scale(1.18)`, opacity: 1, offset: .3 },
      { transform: "translate(0, 0) scale(1.18)", offset: .8 },
      { transform: "translate(0, 0) scale(1)" },
    ], { duration: 850, delay: 320, easing: "cubic-bezier(.35,0,.25,1)", fill: "backwards" });
    return () => flight.cancel();
  }, [phase]);

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();

    return () => modal.close();
  }, []);

  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    modal.scrollTop = 0;
    modal.querySelector<HTMLHeadingElement>("[data-current=true] h2")?.focus({ preventScroll: true });
  }, [phase]);

  function finishSetup() {
    const modal = dialog.current;
    if (!modal || modal.dataset.closing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onDismissWelcome();
      return;
    }

    modal.dataset.closing = "true";
    const exit = modal.animate(
      [
        { opacity: 1, transform: "translateY(0) scale(1)" },
        { opacity: 1, transform: "translateY(-5px) scale(1.008)", offset: 0.22 },
        { opacity: 0, transform: "translateY(20px) scale(.94)", offset: 0.82 },
        { opacity: 0, transform: "translateY(20px) scale(.94)" },
      ],
      { duration: 520, easing: "ease-in-out", fill: "forwards" },
    );
    exit.onfinish = onDismissWelcome;
  }

  return (
    <dialog
      ref={dialog}
      data-quick-setup={theme}
      className={`${styles.setup} ${headline.variable} ${sans.variable}`}
      aria-labelledby={`onboarding-title-${phase}`}
      onCancel={(event) => {
        event.preventDefault();
        if (phase === "welcome") finishSetup();
      }}
    >
      {phase === "help" && (
        <span ref={helpCorner} className={styles.helpCorner} aria-hidden="true"><HelpIcon /></span>
      )}
      <div className={styles.panel}>
        <div className={styles.brand}>Intrisal</div>
        <div className={styles.steps}>
          <div className={styles.step} data-current={phase === "appearance"} inert={phase !== "appearance"}>
            <h2 id="onboarding-title-appearance" tabIndex={-1}>Choose your <em>look.</em></h2>
            <p>Which theme feels right for you?</p>
            <div className={styles.themes} role="group" aria-label="Appearance">
              {(["light", "dark"] as const).map((mode) => (
                <button key={mode} type="button" data-mode={mode} aria-pressed={theme === mode}
                  onClick={() => onThemeChange(mode)}>
                  <svg viewBox="0 0 200 100" aria-hidden="true">
                    <rect x="12" y="12" width="45" height="6" rx="3" fill="currentColor" />
                    <circle cx="184" cy="15" r="5" fill="var(--chart)" />
                    <g stroke="currentColor" opacity=".12">
                      <path d="M12 37H188M12 56H188M12 75H188" />
                    </g>
                    <path d="M12 81 30 70 42 75 59 53 72 59 88 44 106 60 121 49 134 54 156 32 169 41 188 24"
                      stroke="var(--chart)" strokeWidth="3" strokeLinejoin="round" fill="none" />
                  </svg>
                  <strong>{mode === "light" ? "Light" : "Dark"}</strong>
                </button>
              ))}
            </div>
            <button type="button" className={styles.start} onClick={onContinue}>Continue <Arrow /></button>
            <small>You can change this anytime in your profile.</small>
          </div>
          <div className={styles.step} data-current={phase === "experience"} inert={phase !== "experience"}>
            <h2 id="onboarding-title-experience" tabIndex={-1}>How do you <em>invest?</em></h2>
            <p>Choose the experience that best fits you.</p>
            <div className={styles.options} role="group" aria-label="Investor experience">
              {EXPERIENCE_OPTIONS.map((option) => (
                <button key={option.id} type="button" onClick={() => onSelectExperience(option.id)}>
                  <span className={styles.icon}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                      <path d={option.icon} />
                    </svg>
                  </span>
                  <span><strong>{option.title}</strong>{option.description}</span>
                  <Arrow />
                </button>
              ))}
            </div>
          </div>
          <div className={styles.step} data-current={phase === "help"} inert={phase !== "help"}>
            <h2 id="onboarding-title-help" tabIndex={-1}>Help is <em>one click away.</em></h2>
            <p>New to investing? Get a guided tour of the page you’re on whenever you need one.</p>
            <div className={styles.helpPreview}>
              <div>
                <strong>Look for the Help button</strong>
                <span>Top-right corner of Intrisal</span>
              </div>
              <span ref={helpSource} className={styles.helpSpotlight} aria-hidden="true"><HelpIcon /></span>
            </div>
            <small>Use it to get your bearings on a stock page, learn how to read a chart, or revisit a feature at your own pace.</small>
            <button type="button" className={styles.start} onClick={onContinue} disabled={helpSeconds > 0}>
              Continue <span className={styles.helpCountdown} aria-hidden="true">{helpSeconds > 0 ? `${helpSeconds}s` : <Arrow />}</span>
            </button>
            <span className={styles.helpTimerStatus} role="status">
              {helpSeconds > 0 ? "Continue will be available after three seconds." : "Continue is available."}
            </span>
          </div>
          <div className={styles.step} data-current={phase === "holdings"} inert={phase !== "holdings"}>
            <h2 id="onboarding-title-holdings" tabIndex={-1}>Add your <em>holdings.</em></h2>
            <p>Upload a screenshot or import a CSV. They go straight into Holdings after you review them.</p>
            <div className={styles.options} role="group" aria-label="Holdings import">
              {HOLDINGS_OPTIONS.map((option) => (
                <button key={option.id} type="button" onClick={() => onSelectHoldingsImport(option.id)}>
                  <span className={styles.icon}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                      <path d={option.icon} />
                    </svg>
                  </span>
                  <span><strong>{option.title}</strong>{option.description}</span>
                  <Arrow />
                </button>
              ))}
            </div>
            {holdingsNote ? <p className={styles.holdingsNote} role="status">{holdingsNote}</p> : null}
            <button type="button" className={styles.start} onClick={onSkipHoldings}>Skip for now <Arrow /></button>
            <small>You can add holdings later from the Holdings tab.</small>
          </div>
          <div className={styles.step} data-current={phase === "choose"} inert={phase !== "choose"}>
            <h2 id="onboarding-title-choose" tabIndex={-1}>Welcome{firstName && ","} <em>{firstName || "to Intrisal"}.</em></h2>
            <p>How would you like to explore Intrisal?</p>
            <div className={styles.options} role="group" aria-label="Walkthrough preference">
              {WALKTHROUGH_OPTIONS.map((option) => (
                <button key={option.id} type="button" onClick={() => onSelectWalkthrough(option.id)}>
                  <span className={styles.icon}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                      <path d={option.icon} />
                    </svg>
                  </span>
                  <span><strong>{option.title}</strong>{option.description}</span>
                  <Arrow />
                </button>
              ))}
            </div>
            <small>You can skip either walkthrough at any time.</small>
          </div>
          <div className={styles.step} data-current={phase === "welcome"} inert={phase !== "welcome"}>
            <svg className={styles.success} viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <circle cx="32" cy="32" r="32" fill="currentColor" />
              <path d="m18 32 10 10 18-20" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <h2 id="onboarding-title-welcome" tabIndex={-1}>You’re <em>all set.</em></h2>
            <p>Search for a stock or ETF to start exploring, or save companies to your Watchlist.</p>
            <button type="button" className={styles.start} onClick={finishSetup}>
              Get started <Arrow />
            </button>
            <small>Use <span className={styles.help} aria-label="Help"><HelpIcon /></span> in the top right to replay a page tour.</small>
          </div>
        </div>
      </div>
    </dialog>
  );
}
