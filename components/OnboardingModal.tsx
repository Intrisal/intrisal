"use client";

import { useEffect } from "react";
import { HelpIcon } from "@/components/Icons";

export type InvestorExperience = "beginner" | "intermediate" | "advanced";
export type OnboardingPhase = "choose" | "welcome";

const EXPERIENCE_OPTIONS: {
  id: InvestorExperience;
  title: string;
  description: string;
}[] = [
  {
    id: "beginner",
    title: "Beginner",
    description: "New to investing or learning the ropes. You will go through a guided walkthrough of Intrisal before you start.",
  },
  {
    id: "intermediate",
    title: "Intermediate",
    description: "Comfortable with stocks, ratios, and fundamentals. You can take the walkthrough or skip it.",
  },
  {
    id: "advanced",
    title: "Advanced",
    description: "Experienced investor focused on valuation, filings, and portfolio tools. You can take the walkthrough or skip it.",
  },
];

function HelpButtonMention() {
  return (
    <span className="onboarding-help-mention">
      <span className="onboarding-help-chip" aria-hidden="true">
        <HelpIcon />
      </span>
      <span className="sr-only">Help</span>
    </span>
  );
}

export function OnboardingModal({
  phase,
  userName,
  experience,
  onSelectExperience,
  onDismissWelcome,
}: {
  phase: OnboardingPhase;
  userName?: string | null;
  experience: InvestorExperience | null;
  onSelectExperience: (level: InvestorExperience) => void;
  onDismissWelcome: () => void;
}) {
  const firstName = userName?.trim().split(/\s+/)[0] || "";

  useEffect(() => {
    if (phase !== "welcome") return;
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key === "Escape") {
        ev.preventDefault();
        onDismissWelcome();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, onDismissWelcome]);

  return (
    <div
      className="onboarding-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="onboarding-card">
        {phase === "choose" ? (
          <>
            <p className="onboarding-kicker">Quick setup</p>
            <h2 id="onboarding-title" className="onboarding-title">
              {firstName ? `Welcome, ${firstName}. What is your investing experience?` : "What is your investing experience?"}
            </h2>
            <p className="onboarding-sub">
              Pick the option that fits best so we can tailor your start on Intrisal.
            </p>
            <div className="onboarding-options" role="group" aria-label="Investing experience level">
              {EXPERIENCE_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="onboarding-option"
                  onClick={() => onSelectExperience(option.id)}
                >
                  <span className="onboarding-option-head">
                    <strong>{option.title}</strong>
                  </span>
                  <span className="onboarding-option-desc">{option.description}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="onboarding-welcome">
            <p className="onboarding-kicker">You are all set</p>
            <h2 id="onboarding-title" className="onboarding-title">
              {firstName ? `Welcome to Intrisal, ${firstName}` : "Welcome to Intrisal"}
            </h2>
            <p className="onboarding-sub">
              {experience === "beginner" ? (
                <>
                  You have seen the full platform. Start by searching any stock, building your watchlist, or exploring visual lessons in Learn. Click{" "}
                  <HelpButtonMention /> in the top right anytime for a walkthrough of the page you are on.
                </>
              ) : (
                <>
                  Everything is ready for you. Search any stock for signals, valuation history, fundamentals, and SEC filings, or build your watchlist and holdings. Click{" "}
                  <HelpButtonMention /> in the top right anytime for a walkthrough of the page you are on.
                </>
              )}
            </p>
            <button
              type="button"
              className="onboarding-primary-btn"
              onClick={onDismissWelcome}
            >
              Get started
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
