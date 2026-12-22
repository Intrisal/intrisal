"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { ProfileIcon } from "@/components/Icons";
import type { BillingAccessStatus } from "@/lib/billing";
import { navigateWithCurtain } from "@/lib/routeTransition";
import { signOutAndReload, type SessionUser } from "@/lib/useSessionUser";

const features = [
  { id: "graph-analysis", label: "Stock analysis", short: "Analysis" },
  { id: "stock-signals", label: "Stock signals", short: "Signals" },
  { id: "signals", label: "Signal backtest", short: "Backtest" },
  { id: "features", label: "Advanced KPIs", short: "Advanced" },
  { id: "financials", label: "Fundamentals & valuation", short: "Financials" },
  { id: "risk-outlook", label: "Risk Outlook" },
  { id: "tools", label: "Portfolio tools", short: "Tools" },
  { id: "learn-preview", label: "Learn" },
  { id: "get-started", label: "Get started" },
];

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
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [featuresMounted, setFeaturesMounted] = useState(false);
  const featuresTrigger = useRef<HTMLButtonElement>(null);
  const featuresId = useId();
  const navRef = useRef<HTMLElement>(null);
  const compactButton = useRef<HTMLButtonElement>(null);
  const navContent = useRef<HTMLDivElement>(null);
  const featuresVisible = featuresOpen || featuresMounted;
  const compact = !!section && !expanded && !featuresVisible;

  useLayoutEffect(() => {
    if (featuresOpen) {
      setFeaturesMounted(true);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFeaturesMounted(false);
      return;
    }
    const timeout = window.setTimeout(() => setFeaturesMounted(false), 160);
    return () => window.clearTimeout(timeout);
  }, [featuresOpen]);

  useLayoutEffect(() => {
    const nav = navRef.current!;
    const label = compactButton.current!;
    const content = navContent.current!;
    function measure() {
      // Animate between measured widths so each mode still fits its content.
      nav.style.setProperty("--compact-width", label.getBoundingClientRect().width + "px");
      nav.style.setProperty("--expanded-width", content.getBoundingClientRect().width + "px");
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(label);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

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
    const sections = features.map(({ id, short, label }) => ({
      element: document.getElementById(id),
      label: short ?? label,
    }));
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
    if (!open && !expanded && !featuresOpen) return;
    function onDoc(ev: MouseEvent) {
      const target = ev.target instanceof Element ? ev.target : null;
      if (!target?.closest(".market-nav")) setExpanded(false);
      if (!target?.closest(".nav-feature-menu")) setFeaturesOpen(false);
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
  }, [open, expanded, featuresOpen]);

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
        ref={navRef}
        aria-label="Main"
        className={compact ? "market-nav compact" : "market-nav"}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setExpanded(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") {
            setFeaturesOpen(false);
            setExpanded(false);
          }
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setFeaturesOpen(false);
            setExpanded(false);
          }
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          if (featuresOpen) {
            setFeaturesOpen(false);
            featuresTrigger.current?.focus();
          } else if (section) {
            setExpanded(false);
            const nav = event.currentTarget;
            requestAnimationFrame(() => nav.querySelector<HTMLButtonElement>(".nav-section")?.focus());
          }
        }}
      >
          <button ref={compactButton} inert={!compact} type="button" className="nav-section" aria-label={section + ", open navigation"}
            onClick={(event) => {
              event.stopPropagation();
              const nav = event.currentTarget.parentElement;
              setExpanded(true);
              if (event.detail === 0) requestAnimationFrame(() => nav?.querySelector("a")?.focus());
            }}>
            {section}
          </button>
        <div ref={navContent} className="nav-content" inert={compact}>
            <Link prefetch={false} href="/" className="market-brand"><span><span className="nav-wordmark">Intrisal</span></span></Link>
            <div className="nav-links">
              <div className="nav-feature-menu"
                onBlur={event => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setFeaturesOpen(false);
                }}>
                <button className="nav-features" type="button" ref={featuresTrigger}
                  aria-expanded={featuresOpen} aria-controls={featuresId}
                  onClick={() => setFeaturesOpen(current => !current)}>
                  Features <span className="nav-chevron" aria-hidden="true" />
                </button>
                <div className="nav-feature-popover" id={featuresId} hidden={!featuresVisible}
                  inert={!featuresOpen} data-open={featuresOpen}>
                  <ul>
                    {features.map(({ id, label }) => <li key={id}>
                      <Link prefetch={false} href={(publicPage ? "/" : "") + "#" + id} onClick={() => {
                        setFeaturesOpen(false);
                        setExpanded(false);
                      }}>{label}</Link>
                    </li>)}
                  </ul>
                </div>
              </div>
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
