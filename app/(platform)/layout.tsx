"use client";

import { Dashboard } from "@/components/Dashboard";
import "../platform-features.css";

/** Shared product shell — client layout so Dashboard stays mounted across section routes. */
export default function PlatformLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Dashboard />
      {/* Route pages are URL anchors only; UI lives in Dashboard. */}
      <div hidden aria-hidden="true">{children}</div>
    </>
  );
}
