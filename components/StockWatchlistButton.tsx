"use client";

import { useState } from "react";

export function StockWatchlistButton({ added, disabled, addLabel = "Add to Watchlist", onAdd, onRemove }: {
  added: boolean;
  disabled?: boolean;
  addLabel?: string;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const [previewRemoval, setPreviewRemoval] = useState(false);
  const removing = added && previewRemoval;
  const label = removing ? "Remove from Watchlist" : added ? "Added to Watchlist" : addLabel;
  const shortLabel = removing ? "Remove" : added ? "Added" : addLabel === "Add to Watchlist" ? "Add" : addLabel;

  return (
    <button
      type="button"
      className="stock-watchlist-button"
      data-added={added}
      data-removing={removing}
      disabled={disabled}
      aria-label={added && !removing ? "Added to Watchlist. Remove from Watchlist" : undefined}
      onPointerEnter={event => {
        if (added && event.pointerType !== "touch") setPreviewRemoval(true);
      }}
      onPointerLeave={event => {
        if (event.pointerType !== "touch") setPreviewRemoval(false);
      }}
      onFocus={event => {
        if (added && event.currentTarget.matches(":focus-visible")) setPreviewRemoval(true);
      }}
      onBlur={() => setPreviewRemoval(false)}
      onClick={event => {
        if (!added) onAdd();
        else if (removing || event.detail === 0) {
          setPreviewRemoval(false);
          onRemove();
        } else setPreviewRemoval(true);
      }}
    >
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path className="stock-watchlist-plus" d="M10 5v10M5 10h10" />
        <path className="stock-watchlist-check" pathLength={1} d="m5 10 3.2 3.2L15 6.6" />
        <path className="stock-watchlist-remove" d="m6 6 8 8m0-8-8 8" />
      </svg>
      <span className="stock-watchlist-label-full">{label}</span>
      <span className="stock-watchlist-label-short" aria-hidden="true">{shortLabel}</span>
    </button>
  );
}
