"use client";

import { useEffect, useId, useRef } from "react";
import { SearchIcon } from "@/components/Icons";
import styles from "./StockUnavailable.module.css";

const notices = {
  "not-found": {
    title: "Stock not found", lead: "Stock", emphasis: "not found.",
    description: "We couldn’t find this ticker in our stock directory. Try searching by company name or ticker.",
  },
  stock: {
    title: "Stock data is unavailable", lead: "Stock data is", emphasis: "unavailable.",
    description: "Price history, financials, and valuation are unavailable for this stock. You can search for another company.",
  },
  graph: {
    title: "Graph Analysis is unavailable", lead: "Graph Analysis is", emphasis: "unavailable.",
    description: "We don’t have price history to chart for this stock yet. You can still explore the other tabs.",
  },
  fundamental: {
    title: "Fundamentals are unavailable", lead: "Fundamentals are", emphasis: "unavailable.",
    description: "We don’t have financial data to display in Fundamentals for this stock yet. You can still explore the other tabs.",
  },
} as const;

export function StockUnavailable({ ticker, name, scope, autoOpen, onSearch }: {
  ticker: string;
  name: string;
  scope: keyof typeof notices;
  autoOpen: boolean;
  onSearch: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const opened = useRef(false);
  const { title, lead, emphasis, description } = notices[scope];

  useEffect(() => {
    if (!autoOpen || opened.current || !dialog.current) return;
    dialog.current.showModal();
    opened.current = true;
  }, [autoOpen]);

  return <>
    <section className={styles.empty} aria-label={title}>
      <h2>{title}</h2>
      <button type="button" onClick={() => dialog.current?.showModal()}>View details</button>
    </section>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={styles.card}>
        <button className={styles.close} type="button" aria-label="Close stock data notice" onClick={() => dialog.current?.close()}>×</button>
        <div className={styles.identity}>
          <span>{ticker}</span>
          {scope !== "not-found" && name.toUpperCase() !== ticker && <small>{name}</small>}
        </div>
        <h2 id={titleId}>{lead} <em>{emphasis}</em></h2>
        <p id={descriptionId}>{description}</p>
        <button className={styles.search} type="button" onClick={() => {
          dialog.current?.close();
          requestAnimationFrame(onSearch);
        }}><SearchIcon /> Search stocks</button>
      </div>
    </dialog>
  </>;
}
