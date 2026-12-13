"use client";

import Link from "next/link";
import { navigateWithCurtain } from "@/lib/routeTransition";

type Props = {
  action: "loading" | "open" | "pricing" | "trial";
  closing?: boolean;
};

export function LandingHeroActions({ action, closing = false }: Props) {
  return (
    <div className="market-actions">
      {action === "loading" ? null : action === "open" ? (
        <button className="market-button" onClick={() => void navigateWithCurtain("/home", "to-platform")}>
          Open platform
        </button>
      ) : (
        <Link href="/pricing" className="market-button">
          {action === "pricing" ? "View pricing" : "Start 7-day free trial"}
        </Link>
      )}
      {!closing && (
        <a className="market-button secondary" href="#graph-analysis">
          Explore demo
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v14m-6-6 6 6 6-6" /></svg>
        </a>
      )}
    </div>
  );
}
