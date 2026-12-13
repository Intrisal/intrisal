"use client";

import type { ReactNode } from "react";
import { useSessionUser } from "@/lib/useSessionUser";
import { LandingTopbar } from "./LandingTopbar";
import "./market-theme.css";
import "./market.css";
import "./public-page.css";

export function PublicPageShell({ className, children }: { className: string; children: ReactNode }) {
  const { user } = useSessionUser();
  return (
    <div className={`public-page ${className}`} data-theme="light">
      <div className="market-page public-navigation">
        <LandingTopbar publicPage user={user} billing={undefined} />
      </div>
      {children}
    </div>
  );
}
