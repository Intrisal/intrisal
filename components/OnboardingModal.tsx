"use client";

import { useEffect, useRef } from "react";
import styles from "./OnboardingModal.module.css";
import { HelpIcon } from "@/components/Icons";

export type InvestorExperience = "beginner" | "intermediate" | "advanced";
export type OnboardingPhase = "appearance" | "choose" | "welcome";

const EXPERIENCE_OPTIONS = [
  {
    id: "beginner",
    title: "Beginner",
    description: "I’m learning how stocks and funds work.",
    icon: "M12 21v-6C12 8 16 4 22 4c0 6-4 10-10 10M12 17C6 17 2 14 2 8c6 0 10 3 10 9",
  },
  {
    id: "intermediate",
    title: "Intermediate",
    description: "I compare companies and manage my own investments.",
    icon: "M3 3v17h18M6 14l5-5 4 3 6-7M16 5h5v5",
  },
  {
    id: "advanced",
    title: "Advanced",
    description: "I analyze filings, valuations and portfolio risk.",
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
  userName,
  experience,
  onSelectExperience,
  onDismissWelcome,
}: {
  phase: OnboardingPhase;
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
  onContinue: () => void;
  userName?: string | null;
  experience: InvestorExperience | null;
  onSelectExperience: (level: InvestorExperience) => void;
  onDismissWelcome: () => void;
}) {
  const firstName = userName?.trim().split(/\s+/)[0] || "";

  const dialog = useRef<HTMLDialogElement>(null);
  const choosing = phase === "choose";

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();

    return () => modal.close();
  }, []);

  useEffect(() => {
    dialog.current?.querySelector("h2")?.focus({ preventScroll: true });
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
      className={styles.setup}
      aria-labelledby="onboarding-title"
      onCancel={(event) => {
        event.preventDefault();
        if (phase === "welcome") finishSetup();
      }}
    >
      <div key={phase} className={styles.panel}>
        <div className={styles.brand}>Intrisal</div>
        {phase === "appearance" ? (
          <>
            <h2 id="onboarding-title" tabIndex={-1}>Choose your <em>look.</em></h2>
            <p>Which theme feels right for you?</p>
            <div className={styles.themes} role="group" aria-label="Appearance">
              {(["light", "dark"] as const).map((mode) => (
                <button key={mode} type="button" data-mode={mode} aria-pressed={theme === mode}
                  onClick={() => onThemeChange(mode)}>
                  <svg viewBox="0 0 200 100" aria-hidden="true">
                    <rect x="12" y="12" width="45" height="6" rx="3" fill="currentColor" />
                    <circle cx="184" cy="15" r="5" fill="#5686ef" />
                    <g stroke="currentColor" opacity=".12">
                      <path d="M12 37H188M12 56H188M12 75H188" />
                    </g>
                    <path d="M12 81 30 70 42 75 59 53 72 59 88 44 106 60 121 49 134 54 156 32 169 41 188 24"
                      stroke="#5686ef" strokeWidth="3" strokeLinejoin="round" fill="none" />
                  </svg>
                  <strong>{mode === "light" ? "Light" : "Dark"}</strong>
                </button>
              ))}
            </div>
            <button type="button" className={styles.start} onClick={onContinue}>Continue <Arrow /></button>
            <small>You can change this anytime in your profile.</small>
          </>
        ) : choosing ? (
          <>
            <h2 id="onboarding-title" tabIndex={-1}>Welcome{firstName && ","} <em>{firstName || "to Intrisal"}.</em></h2>
            <p>How experienced are you with investing?</p>
            <div className={styles.options} role="group" aria-label="Investing experience">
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
            <small>Beginners start with a guided tour. Everyone else can skip it.</small>
          </>
        ) : (
          <>
            <svg className={styles.success} viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <circle cx="32" cy="32" r="32" fill="currentColor" />
              <path d="m18 32 10 10 18-20" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <h2 id="onboarding-title" tabIndex={-1}>You’re <em>all set.</em></h2>
            <p>{experience === "beginner"
              ? "Explore a lesson in Learn or search for a company you know to start your watchlist."
              : "Search for a stock to explore its valuation, compare fundamentals or add it to your watchlist."}</p>
            <button type="button" className={styles.start} onClick={finishSetup}>
              Get started <Arrow />
            </button>
            <small>Use <span className={styles.help} aria-label="Help"><HelpIcon /></span> in the top right to replay a page tour.</small>
          </>
        )}
      </div>
    </dialog>
  );
}
