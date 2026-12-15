"use client";

import { useId } from "react";
import { createPortal } from "react-dom";

export function HoldingsLockIcon() {
  const shackleMask = useId();
  return <svg viewBox="0 0 96 96" fill="none" stroke="currentColor"
    strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <defs>
      <mask id={shackleMask} maskUnits="userSpaceOnUse" x="-16" y="-16" width="128" height="128">
        <rect x="-16" y="-16" width="128" height="128" fill="white" stroke="none" />
        <rect x="21" y="42" width="54" height="39" rx="12" fill="black" stroke="none" />
      </mask>
    </defs>
    <g mask={`url(#${shackleMask})`}>
      <path className="hold-vault-shackle" d="M32 45V32a16 16 0 0 1 32 0v13" />
    </g>
    <rect x="23" y="44" width="50" height="35" rx="10" />
    <circle cx="48" cy="59" r="2.5" />
    <path d="M48 62v5" />
  </svg>;
}

export function HoldingsVaultMotion() {
  return createPortal(
    <div className="hold-vault-motion">
      <div className="hold-vault-motion-content" role="status">
        <span className="hold-vault-motion-icon"><HoldingsLockIcon /></span>
        <strong>Holdings locked</strong>
      </div>
    </div>,
    document.body,
  );
}
