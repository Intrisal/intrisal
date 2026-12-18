"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { ProfileIcon } from "@/components/Icons";
import type { BillingAccessStatus } from "@/lib/billing";
import { navigateWithCurtain } from "@/lib/routeTransition";
import { signOutAndReload, type SessionUser } from "@/lib/useSessionUser";

type Props = {
  publicPage?: boolean;
  user: SessionUser | null;
  billing: BillingAccessStatus | null | undefined;
};

export function LandingTopbar({ user, billing, publicPage }: Props) {
  const onLogin = usePathname() === "/login";
  const [profileMenu, setProfileMenu] = useState<"closed" | "open" | "closing">("closed");
  const profileTrigger = useRef<HTMLButtonElement>(null);
  const profileMenuId = useId();
  const open = profileMenu === "open";
  const [section, setSection] = useState("");
  const [expanded, setExpanded] = useState(false);
  const compact = !!section && !expanded;

  function closeProfileMenu() {
    const next = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "closed" : "closing";
    setProfileMenu(current => current === "open" ? next : current);
  }

  const dismissProfileMenu = useEffectEvent(closeProfileMenu);

  useEffect(() => {
    if (profileMenu !== "closing") return;
    const timer = window.setTimeout(() => setProfileMenu("closed"), 180);
    return () => window.clearTimeout(timer);
  }, [profileMenu]);

  useEffect(() => {
    if (publicPage) return;
    const sections = [
      ["#graph-analysis", "Analysis"],
      ["#features", "Advanced"],
      [".company-financials", "Financials"],
      [".risk-profiles", "Risk Outlook"],
      [".market-features", "Tools"],
      [".signal-replay", "Signals"],
      [".learn-preview", "Learn"],
      [".market-close", "Get started"],
    ].map(([selector, label]) => ({ element: document.querySelector(selector), label }));
    function update() {
      if (window.scrollY <= 96) {
        setSection("");
        return;
      }
      let current = "Intrisal";
      for (const { element, label } of sections) {
        if (element && element.getBoundingClientRect().top <= window.innerHeight * 0.35) {
          current = label;
        }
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
  }, [publicPage]);

  useEffect(() => {
    if (!open && !expanded) return;
    function onDoc(ev: MouseEvent) {
      const target = ev.target instanceof Element ? ev.target : null;
      if (!target?.closest(".market-nav")) setExpanded(false);
      if (target?.closest(".account-menu")) return;
      dismissProfileMenu();
    }
    function onKey(ev: KeyboardEvent) {
      if (ev.key === "Escape" && open) {
        dismissProfileMenu();
        profileTrigger.current?.focus();
      }
    }
    document.addEventListener("click", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, expanded]);

  const openPlatform = billing?.hasAccess === true || billing === undefined;
  const pricingLabel = billing && !billing.trialUsed ? "Start free trial" : "View pricing";
  const showPricing = !user || (billing?.hasAccess && billing.reason === "trial");

  return (
    <header className="market-nav-wrap">
      {user ? (
        <div className="account-menu">
          <button
            type="button"
            className="landing-profile-btn"
            ref={profileTrigger}
            aria-label="Profile"
            aria-haspopup="true"
            aria-expanded={open}
            aria-controls={profileMenu !== "closed" ? profileMenuId : undefined}
            onClick={(ev) => {
              ev.stopPropagation();
              if (open) closeProfileMenu();
              else setProfileMenu("open");
            }}
          >
            <ProfileIcon />
          </button>
          {profileMenu !== "closed" ? (
            <div id={profileMenuId} className="landing-profile-menu" data-open={open} inert={!open}
              role="menu" aria-label="Profile menu" onClick={(ev) => ev.stopPropagation()}>
              <p className="landing-profile-kicker">Signed in</p>
              <p className="landing-profile-user">{user.name}</p>
              <p className="landing-profile-email">{user.email}</p>
              {openPlatform ? (
                <button
                  type="button"
                  className="landing-profile-link"
                  role="menuitem"
                  onClick={() => {
                    closeProfileMenu();
                    void navigateWithCurtain("/home", "to-platform");
                  }}
                >
                  Open platform
                </button>
              ) : (
                <Link prefetch={false}
                  className="landing-profile-link"
                  href="/pricing"
                  role="menuitem"
                  onClick={closeProfileMenu}
                >
                  {pricingLabel}
                </Link>
              )}
              <Link prefetch={false} href="/terms" role="menuitem" onNavigate={() => setProfileMenu("closed")}>Terms of Service</Link>
              <Link prefetch={false} href="/privacy" role="menuitem" onNavigate={() => setProfileMenu("closed")}>Privacy Policy</Link>
              <div className="landing-profile-signout-block">
                <button
                  type="button"
                  className="landing-profile-signout"
                  role="menuitem"
                  onClick={() => {
                    closeProfileMenu();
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
            <Link prefetch={false} href="/" className="market-brand"><span><span className="nav-wordmark">Intrisal</span></span></Link>
            <div className="nav-links">
              <a className="nav-features" href={publicPage ? "/#features" : "#features"}>Features</a>
              {showPricing ? (
                <Link prefetch={false} href="/pricing" className="nav-pricing">
                  Pricing
                </Link>
              ) : null}
              {user ? (
                openPlatform ? (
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
                  <Link prefetch={false}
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
                <Link prefetch={false}
                  className="market-button small"
                  href={onLogin ? "/signup" : "/login"}
                >
                  {onLogin ? "Sign up" : "Sign in"}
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
