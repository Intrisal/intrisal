"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ProfileIcon } from "@/components/Icons";
import type { BillingAccessStatus } from "@/lib/billing";
import { navigateWithCurtain } from "@/lib/routeTransition";
import { signOutAndReload, useSessionUser } from "@/lib/useSessionUser";

/**
 * Landing top bar: signed-in users get a profile menu; guests only see pricing / sign-in.
 */
export function LandingTopbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { user, loading } = useSessionUser();
  const [billing, setBilling] = useState<BillingAccessStatus | null>(null);

  useEffect(() => {
    if (!user?.id) {
      setBilling(null);
      setOpen(false);
      return;
    }
    let cancelled = false;
    fetch("/api/billing/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BillingAccessStatus | null) => {
        if (!cancelled) setBilling(data);
      })
      .catch(() => {
        if (!cancelled) setBilling(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!open) return;
    function onDoc(ev: MouseEvent) {
      const target = ev.target instanceof Element ? ev.target : null;
      if (target?.closest(".landing-topbar-menu")) return;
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
  }, [open]);

  // The hero and the closing band carry their own call to action, so the bar only repeats it in between.
  useEffect(() => {
    let frame = 0;
    function measure() {
      frame = 0;
      const view = window.innerHeight;
      const pastHero = window.scrollY > view * 0.6;
      const atClose = window.scrollY + view > document.documentElement.scrollHeight - view * 0.45;
      setScrolled(pastHero && !atClose);
    }
    function onScroll() {
      if (!frame) frame = window.requestAnimationFrame(measure);
    }
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const hasAccess = billing?.hasAccess === true;
  const showPricing =
    !user ||
    (billing != null &&
      billing.reason !== "subscribed" &&
      billing.reason !== "exempt");

  return (
    <header className={"landing-topbar" + (scrolled ? " is-scrolled" : "")}>
      {!loading && user ? (
        <div className="landing-topbar-menu">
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
                  Start free trial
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
      <div className="landing-topbar-right">
        {showPricing ? (
          <Link href="/pricing" prefetch={true} className="landing-topbar-pricing">
            View pricing
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </Link>
        ) : null}
        {user ? (
          hasAccess ? (
            <button
              type="button"
              className="landing-topbar-cta"
              tabIndex={scrolled ? undefined : -1}
              aria-hidden={scrolled ? undefined : true}
              onClick={() => void navigateWithCurtain("/home", "to-platform")}
            >
              Open platform
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            </button>
          ) : (
            <Link
              className="landing-topbar-cta"
              href="/pricing"
              tabIndex={scrolled ? undefined : -1}
              aria-hidden={scrolled ? undefined : true}
            >
              Start free trial
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            </Link>
          )
        ) : (
          <Link
            className="landing-topbar-cta"
            href="/login"
            tabIndex={scrolled ? undefined : -1}
            aria-hidden={scrolled ? undefined : true}
          >
            Sign in
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </Link>
        )}
      </div>
    </header>
  );
}
