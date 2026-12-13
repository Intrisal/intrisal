"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ProfileIcon } from "@/components/Icons";
import type { BillingAccessStatus } from "@/lib/billing";
import { navigateWithCurtain } from "@/lib/routeTransition";
import { signOutAndReload, type SessionUser } from "@/lib/useSessionUser";

type Props = {
  user: SessionUser | null;
  billing: BillingAccessStatus | null | undefined;
};

export function LandingTopbar({ user, billing }: Props) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState("");
  const [expanded, setExpanded] = useState(false);
  const compact = !!section && !expanded && !open;

  useEffect(() => {
    const sections = [
      ["#graph-analysis", "Analysis"],
      [".screener", "Screener"],
      [".simulation", "Simulation"],
      [".vault", "Holdings"],
      [".market-close", "Get started"],
    ].map(([selector, label]) => ({ element: document.querySelector(selector), label }));
    function update() {
      let current = window.scrollY > 96 ? "Intrisal" : "";
      for (const { element, label } of sections) {
        if (element && element.getBoundingClientRect().top <= window.innerHeight * 0.35) current = label;
      }
      setSection(current);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    if (!open && !expanded) return;
    function onDoc(ev: MouseEvent) {
      const target = ev.target instanceof Element ? ev.target : null;
      if (!target?.closest(".market-nav")) setExpanded(false);
      if (target?.closest(".account-menu")) return;
      setOpen(false);
    }
    function onKey(ev: KeyboardEvent) {
      if (ev.key === "Escape") setOpen(false);
    }
    document.addEventListener("click", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, expanded]);

  const hasAccess = billing?.hasAccess === true;
  const pricingLabel = billing && !billing.trialUsed ? "Start free trial" : "View pricing";
  const showPricing = !user || (hasAccess && billing.reason === "trial");

  return (
    <header className="market-nav-wrap">
      <nav
        aria-label="Main"
        className={compact ? "market-nav compact" : "market-nav"}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setExpanded(true);
        }}
        onPointerLeave={() => setExpanded(false)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setExpanded(false);
        }}
      >
        {compact && (
          <button type="button" className="nav-section" aria-label={section + ", open navigation"}
            onClick={(event) => {
              event.stopPropagation();
              const nav = event.currentTarget.parentElement;
              setExpanded(true);
              if (event.detail === 0) requestAnimationFrame(() => nav?.querySelector("a")?.focus());
            }}>
            {section}
          </button>
        )}
        <div className="nav-content" inert={compact}>
            <Link href="/" className="market-brand">Intrisal</Link>
            {user ? (
              <div className="account-menu">
                <button
                  type="button"
                  className="landing-profile-btn"
                  aria-label="Profile"
                  aria-haspopup="true"
                  aria-expanded={open}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setOpen((value) => !value);
                  }}
                >
                  <ProfileIcon />
                </button>
                {open ? (
                  <div className="landing-profile-menu" role="menu" aria-label="Profile menu" onClick={(ev) => ev.stopPropagation()}>
                    <p className="landing-profile-kicker">Signed in</p>
                    <p className="landing-profile-user">{user.name}</p>
                    <p className="landing-profile-email">{user.email}</p>
                    {hasAccess ? (
                      <button
                        type="button"
                        className="landing-profile-link"
                        role="menuitem"
                        onClick={() => {
                          setOpen(false);
                          void navigateWithCurtain("/home", "to-platform");
                        }}
                      >
                        Open platform
                      </button>
                    ) : (
                      <Link
                        className="landing-profile-link"
                        href="/pricing"
                        role="menuitem"
                        onClick={() => setOpen(false)}
                      >
                        {pricingLabel}
                      </Link>
                    )}
                    <div className="landing-profile-signout-block">
                      <button
                        type="button"
                        className="landing-profile-signout"
                        role="menuitem"
                        onClick={() => {
                          setOpen(false);
                          void signOutAndReload();
                        }}
                      >
                        Sign out
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="nav-links">
              <a className="nav-features" href="#features">Features</a>
              {showPricing ? (
                <Link href="/pricing" prefetch={true} className="nav-pricing">
                  Pricing
                </Link>
              ) : null}
              {user ? (
                hasAccess ? (
                  <button
                    type="button"
                    className="market-button small"
                    onClick={() => void navigateWithCurtain("/home", "to-platform")}
                  >
                    Open platform
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 8h10M9 4l4 4-4 4" />
                    </svg>
                  </button>
                ) : (
                  <Link
                    className="market-button small"
                    href="/pricing"
                  >
                    {pricingLabel}
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 8h10M9 4l4 4-4 4" />
                    </svg>
                  </Link>
                )
              ) : (
                <Link
                  className="market-button small"
                  href="/login"
                >
                  Sign in
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 8h10M9 4l4 4-4 4" />
                  </svg>
                </Link>
              )}
            </div>
        </div>
      </nav>
    </header>
  );
}
