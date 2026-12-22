"use client";

import { useEffect, useId, useRef } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { SearchIcon } from "@/components/Icons";
import styles from "./StockUnavailable.module.css";

const notices = {
  "not-found": {
    title: "Stock not found",
    description: "We couldn’t find this ticker in our stock directory. Try searching by company name or ticker.",
  },
  stock: {
    title: "Stock data is unavailable",
    description: "Price history, financials, and valuation are unavailable for this stock. You can search for another company.",
  },
  graph: {
    title: "Graph Analysis is unavailable",
    description: "We don’t have price history to chart for this ticker yet. You can still explore the other tabs.",
  },
  fundamental: {
    title: "Fundamentals are unavailable",
    description: "We don’t have financial data to display in Fundamentals for this stock yet. You can still explore the other tabs.",
  },
} as const;

export function StockUnavailable({ ticker, name, scope, autoOpen, allowAutoOpen, onSearch }: {
  ticker: string;
  name: string;
  scope: keyof typeof notices;
  autoOpen: boolean;
  allowAutoOpen?: () => boolean;
  onSearch: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const opened = useRef(false);
  const { title, description } = notices[scope];
  const showName = scope !== "not-found" && name !== ticker;

  useEffect(() => {
    if (!autoOpen || opened.current || !dialog.current) return;
    if (allowAutoOpen && !allowAutoOpen()) return;
    dialog.current.showModal();
    opened.current = true;
  }, [autoOpen, allowAutoOpen]);

  return <>
    <section className={styles.empty} aria-label={title}>
      <h2>{title}</h2>
      <p>{description}</p>
      <button type="button" onClick={() => dialog.current?.showModal()}>View details</button>
    </section>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={styles.card}>
        <button className={styles.close} type="button" aria-label="Close stock data notice" onClick={() => dialog.current?.close()}>×</button>
        <div className={styles.identity}>
          {scope !== "not-found" && <span className={styles.logo} aria-hidden="true"><BrandLogo tk={ticker} /></span>}
          <span className={styles.identityText}>
            <strong>{showName ? name : ticker}</strong>
            {showName && <small>{ticker}</small>}
          </span>
        </div>
        <h2 id={titleId}>{title}</h2>
        <p id={descriptionId}>{description}</p>
        <button className={styles.search} type="button" onClick={() => {
          dialog.current?.close();
          requestAnimationFrame(onSearch);
        }}><SearchIcon /> Search stocks</button>
      </div>
    </dialog>
  </>;
}
