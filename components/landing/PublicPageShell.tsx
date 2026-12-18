"use client";

import type { ReactNode } from "react";
import { useSessionUser } from "@/lib/useSessionUser";
import { LandingTopbar } from "./LandingTopbar";
import { useLandingBilling } from "./useLandingBilling";
import { headline, sans } from "./publicFonts";
import "./market.css";
import "./public-page.css";

export function PublicPageShell({ className, children }: { className: string; children: ReactNode }) {
  const { user } = useSessionUser({ reuseResolvedSession: true });
  const billing = useLandingBilling(className === "legal-page" ? user?.id : undefined);
  return (
    <div className={`public-page ${className} ${headline.variable} ${sans.variable}`} data-theme="light">
      <div className="market-page public-navigation">
        <LandingTopbar publicPage user={user} billing={billing} />
      </div>
      {children}
    </div>
  );
}
