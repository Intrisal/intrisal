"use client";

import { useEffect, useRef, useState } from "react";
import type { LearnLessonId } from "@/lib/learnDecks";
import { headline, sans } from "./landing/publicFonts";
import styles from "./LearnInvestorSetup.module.css";

export const investorStyles = {
  etf: {
    title: "ETFs only", mix: "100% broad-market ETFs", fundShare: 100, lesson: "etf",
    summary: "Buy a fund that holds many companies for you.",
    risk: "Usually less exposed to any one company",
    detail: "A broad-market ETF spreads your money across many companies. A bad earnings report from one company usually has a smaller effect, but a broad market selloff can still pull the whole fund down.",
  },
  mixed: {
    title: "A 50/50 mix", mix: "50% ETFs · 50% stocks", fundShare: 50, lesson: "diversification",
    summary: "Put half in broad funds and pick stocks for the other half.",
    risk: "More exposure to the companies you pick",
    detail: "The ETF half spreads risk across many companies. The stocks you choose can make the portfolio swing more, especially if they’re in the same industry or already make up a big share of your ETF.",
  },
  stocks: {
    title: "Individual stocks only", mix: "100% individual stocks", fundShare: 0, lesson: "stock",
    summary: "Choose every company in your portfolio.",
    risk: "Potentially the biggest swings when concentrated",
    detail: "With only a few stocks, news about a single company can move your whole portfolio. Spreading your choices across companies and industries can reduce that risk, while market downturns can still affect them together.",
  },
} satisfies Record<string, { title: string; mix: string; fundShare: number; lesson: LearnLessonId; summary: string; risk: string; detail: string }>;

export type InvestorStyle = keyof typeof investorStyles;
const choices = ["etf", "mixed", "stocks"] as const;

export function readInvestorStyle(key: string): InvestorStyle | null {
  try {
    const saved = localStorage.getItem(key);
    return choices.find(choice => choice === saved) ?? null;
  } catch {
    return null;
  }
}

export function LearnInvestorSetup({ initialStyle, onFinish }: {
  initialStyle: InvestorStyle | null;
  onFinish: (style: InvestorStyle) => void;
}) {
  const [selected, setSelected] = useState(initialStyle);
  const [review, setReview] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const option = selected ? investorStyles[selected] : null;

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [review]);

  return (
    <section className={`${styles.setup} ${headline.variable} ${sans.variable}`} aria-labelledby="learn-setup-title">
      <div className={styles.step}>
        <span>{review ? "Portfolio risk" : "Investing approach"} · {review ? "2 of 2" : "1 of 2"}</span>
        <progress aria-label="Learn setup progress" value={review ? 2 : 1} max={2} />
      </div>
      <div key={String(review)} className={styles.content}>
        <header className={styles.intro}>
          <h2 id="learn-setup-title" ref={title} tabIndex={-1}>
            {review ? "How might your portfolio move?" : "What type of investor do you want to be?"}
          </h2>
          <p>{review
            ? "Volatility is how much your portfolio’s value swings up and down."
            : "Pick a portfolio mix to see how it can affect risk."}</p>
        </header>
        {review && option ? (
          <>
            <div className={styles.explanation}>
              <span className={styles.selection}>{option.title} · {option.mix}</span>
              <strong>{option.risk}</strong>
              <p>{option.detail}</p>
            </div>
            <p className={styles.note}>
              These examples assume broad-market stock ETFs. A narrowly focused or leveraged ETF can swing sharply, too.{" "}
              <a href="https://www.investor.gov/introduction-investing/getting-started/asset-allocation" target="_blank" rel="noreferrer">Learn about diversification ↗</a>
            </p>
          </>
        ) : (
          <div className={styles.choices} role="group" aria-label="Investing approach">
            {choices.map(choice => {
              const item = investorStyles[choice];
              return (
                <button key={choice} type="button" aria-pressed={selected === choice} onClick={() => setSelected(choice)}>
                  <strong>{item.title}<span className={styles.check} aria-hidden="true">{selected === choice ? "✓" : ""}</span></strong>
                  <span>{item.mix}</span>
                  <span className={styles.mix} aria-hidden="true">
                    <span style={{ width: item.fundShare + "%" }} />
                  </span>
                  <span>{item.summary}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <footer className={styles.footer}>
        {review && <button type="button" onClick={() => setReview(false)}>Back</button>}
        <button type="button" disabled={!selected} onClick={() => {
          if (!selected) return;
          if (review) onFinish(selected);
          else setReview(true);
        }}>{review ? "Save and explore lessons" : "Continue"} →</button>
      </footer>
    </section>
  );
}
