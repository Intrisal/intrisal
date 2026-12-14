"use client";

import { useEffect, useState, type CSSProperties } from "react";
import type { LearnLessonId } from "@/lib/learnDecks";
import styles from "./LearnFlashcards.module.css";

const LOOP_MS = 6400;

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number) {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOut(t: number) {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function seg(p: number, start: number, end: number) {
  return clamp01((p - start) / (end - start));
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * clamp01(t);
}

function useLoopProgress(playing: boolean, durationMs: number) {
  const [progress, setProgress] = useState(0.55);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    let elapsed = progress * durationMs;

    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      elapsed = (elapsed + dt) % durationMs;
      setProgress(elapsed / durationMs);
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, durationMs]);

  return progress;
}

const DEMO_CAPTIONS: Record<LearnLessonId, readonly [string, string, string]> = {
  stock: [
    "A whole company is split into equal shares",
    "Buying 1 of 100 shares gives you 1% ownership",
    "As the company grows more valuable, your slice grows too",
  ],
  index: [
    "Individual stocks move up and down each day",
    "An index blends the whole group together",
    "One combined number shows the overall direction",
  ],
  sp500: [
    "The S&P 500 tracks ~500 large U.S. companies",
    "Bigger companies carry more weight in the index",
    "When large leaders rise, they lift the whole index",
  ],
  benchmark: [
    "Track your stock and the S&P 500 over the exact same year",
    "Your stock gained +6% while the S&P 500 gained +9%",
    "The benchmark reveals a 3 percentage point gap",
  ],
  "market-cap": [
    "Market cap = share price × total shares",
    "10M shares × $20/share = $200M total value",
    "A lower share price can still be a bigger company",
  ],
  etf: [
    "Instead of buying dozens of stocks one by one…",
    "An ETF packs them into a single basket",
    "One trade gives you a slice of the entire group",
  ],
  return: [
    "Start with a $100 investment",
    "Share price rises to $105 (+$5) and pays a $2 dividend",
    "Total return combines both: +$7 (+7%)",
  ],
  diversification: [
    "One stock takes the full hit when bad news arrives",
    "A diversified basket spreads money across industries",
    "One company’s dip barely shakes the whole portfolio",
  ],
  pe: [
    "Compare a stock’s price ($60) to its yearly profit per share ($3)",
    "Count how many years of profit equal the price",
    "$60 ÷ $3 = 20× P/E",
  ],
  revenue: [
    "Every customer purchase flows straight into revenue",
    "100 items × $20 each = $2,000 in sales",
    "Revenue is the top line, before any costs are paid",
  ],
  income: [
    "Start with $100 in sales and pay $70 to run the business",
    "$30 remains as operating income",
    "Pay $10 in interest and taxes → $20 net income",
  ],
  "profit-margin": [
    "Start with $100 in customer sales",
    "$80 goes to costs, rent, staff, and taxes",
    "$20 stays as profit → 20% net profit margin",
  ],
  "diluted-eps": [
    "$100M in profit shared across existing shares",
    "Include employee stock awards → 50M diluted shares",
    "$100M ÷ 50M shares = $2.00 diluted EPS",
  ],
  fcf: [
    "Operations bring in $100 of real cash",
    "$30 pays for equipment and buildings (capex)",
    "$70 remains as free cash flow",
  ],
  "capex-intensity": [
    "Asset-light companies keep most sales after equipment costs",
    "Capital-heavy companies reinvest a bigger slice into equipment",
    "$20 capex ÷ $100 revenue = 20% capex intensity",
  ],
  ttm: [
    "Add the four most recent reported quarters together",
    "When a new quarter arrives, the oldest one drops off",
    "Always one full rolling year: $110 TTM revenue",
  ],
  valuation: [
    "Both stocks cost $50 per share",
    "Company A earns $5/share (10×) · Company B earns $2/share (25×)",
    "Multiples show how much profit each $50 buys",
  ],
  "adjusted-pe": [
    "Start with reported earnings that include a one-time gain",
    "Strip out the rare windfall to see normal profit ($3/share)",
    "$60 price ÷ $3 adjusted EPS = 20× adjusted P/E",
  ],
  "forward-pe": [
    "Trailing P/E looks backward at last year’s $3 profit (20×)",
    "Forward P/E looks ahead at next year’s expected $4 profit",
    "$60 ÷ $4 expected EPS = 15× forward P/E",
  ],
  "ev-nopat": [
    "Enterprise value = Market Cap + Debt − Cash ($500M)",
    "Compare full buyout cost against $50M operating profit (NOPAT)",
    "$500M ÷ $50M = 10× EV/NOPAT",
  ],
  "intrisal-valuation": [
    "Plot a company’s own historical valuation median (20×)",
    "Today’s 16× multiple sits 20% below its normal level",
    "Intrisal blends EV/NOPAT (70%) and adjusted P/E (30%)",
  ],
  "multiple-compression": [
    "Earnings stay steady at $5 per share",
    "Investors pull the P/E multiple down from 20× to 15×",
    "Implied share price falls from $100 to $75",
  ],
  "closing-price": [
    "Prices move all day from 9:30 AM to 4:00 PM",
    "At the closing bell, trading wraps up at $50",
    "That $50 closing price becomes the day’s official chart point",
  ],
  "moving-averages": [
    "Daily prices zigzag up and down",
    "The 50-day average reacts quickly to recent shifts",
    "The 200-day average smooths out the long-term trend",
  ],
  timeframes: [
    "Zoomed into 3M, the recent rebound looks strong (+12%)",
    "Zoomed out to 1Y, the bigger picture shows −14%",
    "Check multiple timeframes to avoid zoom bias",
  ],
  "week-range": [
    "Mark the past year’s lowest ($80) and highest ($120) prices",
    "Place today’s $100 price right between them",
    "Instantly see where the stock sits in its yearly range",
  ],
  "intrisal-signal": [
    "Check price vs. moving averages, revenue growth, and valuation",
    "Each rule evaluates the live company data",
    "Combined into a rule-based Buy or Hold research signal",
  ],
};

export function LearnLessonDemo({
  id,
  hue,
  title,
  visible = true,
}: {
  id: LearnLessonId;
  hue: number;
  title: string;
  visible?: boolean;
}) {
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPlaying(false);
    }
  }, []);

  const p = useLoopProgress(playing && visible, LOOP_MS);
  const captions = DEMO_CAPTIONS[id];
  const caption = p < 0.34 ? captions[0] : p < 0.68 ? captions[1] : captions[2];
  const accent = `hsl(${hue} 72% 66%)`;
  const accentSoft = `hsl(${hue} 68% 60% / 0.2)`;
  const accentBorder = `hsl(${hue} 68% 66% / 0.45)`;

  return (
    <figure
      className={styles.demoStage}
      style={
        {
          "--demo-hue": hue,
          "--demo-accent": accent,
        } as CSSProperties
      }
      aria-label={`Animated visual demo for ${title}`}
    >
      <div className={styles.demoTopBar}>
        <button
          type="button"
          className={styles.demoToggle}
          onClick={() => setPlaying((v) => !v)}
          aria-label={playing ? "Pause demo" : "Play demo"}
        >
          {playing ? (
            <>
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="currentColor">
                <rect x="3" y="2.5" width="3.5" height="11" rx="1" />
                <rect x="9.5" y="2.5" width="3.5" height="11" rx="1" />
              </svg>
              Pause
            </>
          ) : (
            <>
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="currentColor">
                <path d="M4 2.8v10.4L13 8 4 2.8z" />
              </svg>
              Play
            </>
          )}
        </button>
      </div>

      <div className={styles.demoCanvas}>
        <svg viewBox="0 0 640 310" className={styles.demoSvg} role="img" aria-label={caption}>
          <defs>
            <linearGradient id={`grad-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accent} stopOpacity="0.45" />
              <stop offset="100%" stopColor={accent} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <DemoScene id={id} p={p} accent={accent} accentSoft={accentSoft} accentBorder={accentBorder} />
        </svg>
      </div>

      <figcaption className={styles.demoFooter}>
        <span className={styles.demoCaption}>{caption}</span>
        <div className={styles.demoTrack} aria-hidden="true">
          <div className={styles.demoFill} style={{ width: `${Math.round(p * 100)}%` }} />
        </div>
      </figcaption>
    </figure>
  );
}

type SceneProps = {
  id: LearnLessonId;
  p: number;
  accent: string;
  accentSoft: string;
  accentBorder: string;
};

const INK = "rgba(255,255,255,0.95)";
const INK2 = "rgba(255,255,255,0.68)";
const INK3 = "rgba(255,255,255,0.4)";
const CARD = "rgba(255,255,255,0.06)";
const LINE = "rgba(255,255,255,0.14)";
const GREEN = "#6ee7b7";
const RED = "#fca5a5";
const AMBER = "#fcd34d";

function DemoScene({ id, p, accent, accentSoft, accentBorder }: SceneProps) {
  switch (id) {
    case "stock": {
      const pull = easeInOut(seg(p, 0.22, 0.5)) - easeInOut(seg(p, 0.85, 0.98));
      const grow = easeInOut(seg(p, 0.52, 0.8)) - easeInOut(seg(p, 0.85, 0.98));
      const dx = pull * 26;
      const dy = -pull * 18;
      const sharePrice = Math.round(100 + grow * 35);
      return (
        <g>
          {/* Whole company circle */}
          <circle cx="220" cy="158" r="88" fill={CARD} stroke={LINE} strokeWidth="2" />
          {/* Subtle grid lines showing slices */}
          {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const x2 = Math.round((220 + Math.cos(rad) * 88) * 100) / 100;
            const y2 = Math.round((158 + Math.sin(rad) * 88) * 100) / 100;
            return (
              <line
                key={deg}
                x1="220"
                y1="158"
                x2={x2}
                y2={y2}
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1"
              />
            );
          })}
          {/* The highlighted segment pulls away from the ring's outer edge. */}
          <g transform={`translate(${dx}, ${dy})`}>
            <path
              d="M 252.53 125.47 L 282.23 95.77 A 88 88 0 0 1 306.66 142.72 L 265.30 150.01 A 46 46 0 0 0 252.53 125.47 Z"
              fill={accent}
              fillOpacity="0.85"
              stroke="#fff"
              strokeOpacity="0.4"
              strokeWidth="1.5"
            />
          </g>
          <circle cx="220" cy="158" r="46" fill="#10131a" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
          <text x="220" y="155" textAnchor="middle" fill={INK} fontSize="13" fontWeight="700">
            100 Shares
          </text>
          <text x="220" y="173" textAnchor="middle" fill={INK3} fontSize="11">
            Whole company
          </text>

          {/* Right side ownership card */}
          <g transform="translate(365, 86)">
            <rect width="220" height="142" rx="16" fill={CARD} stroke={accentBorder} strokeWidth="1.5" />
            <text x="20" y="34" fill={accent} fontSize="12" fontWeight="700" letterSpacing="0.06em">
              YOUR SHARE
            </text>
            <text x="20" y="70" fill={INK} fontSize="30" fontWeight="700">
              1% Owner
            </text>
            <text x="20" y="96" fill={INK2} fontSize="13">
              1 of 100 equal pieces
            </text>
            <rect x="20" y="108" width="180" height="22" rx="6" fill={accentSoft} />
            <text x="30" y="123" fill={INK} fontSize="12" fontWeight="600">
              Share value: ${sharePrice} {grow > 0.2 ? "↑" : ""}
            </text>
          </g>
        </g>
      );
    }

    case "index": {
      const wave = Math.sin(p * Math.PI * 2);
      const items = [
        { name: "Tech A", chg: +(1.8 + wave * 0.9).toFixed(1) },
        { name: "Tech B", chg: +(0.9 + Math.cos(p * Math.PI * 2) * 0.8).toFixed(1) },
        { name: "Tech C", chg: +(-0.4 + wave * 0.7).toFixed(1) },
        { name: "Tech D", chg: +(2.1 - wave * 0.5).toFixed(1) },
      ];
      const avg = +(items.reduce((s, i) => s + i.chg, 0) / items.length).toFixed(1);
      return (
        <g>
          {items.map((item, idx) => {
            const y = 52 + idx * 56;
            const pos = item.chg >= 0;
            return (
              <g key={item.name}>
                <rect x="56" y={y} width="190" height="42" rx="10" fill={CARD} stroke={LINE} />
                <text x="72" y={y + 25} fill={INK} fontSize="14" fontWeight="600">
                  {item.name}
                </text>
                <text
                  x="230"
                  y={y + 25}
                  textAnchor="end"
                  fill={pos ? GREEN : RED}
                  fontSize="14"
                  fontWeight="700"
                >
                  {pos ? `+${item.chg}%` : `${item.chg}%`}
                </text>
                <path
                  d={`M 248 ${y + 21} C 300 ${y + 21}, 312 155, 368 155`}
                  fill="none"
                  stroke={accentBorder}
                  strokeWidth="1.8"
                  strokeDasharray="4 4"
                  strokeDashoffset={-p * 40}
                />
              </g>
            );
          })}
          <g transform="translate(370, 92)">
            <rect width="214" height="126" rx="18" fill={accentSoft} stroke={accent} strokeWidth="1.8" />
            <text x="107" y="36" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700" letterSpacing="0.08em">
              STOCK INDEX
            </text>
            <text x="107" y="82" textAnchor="middle" fill={INK} fontSize="38" fontWeight="700">
              {avg >= 0 ? `+${avg}%` : `${avg}%`}
            </text>
            <text x="107" y="106" textAnchor="middle" fill={INK2} fontSize="12">
              One score for the whole group
            </text>
          </g>
        </g>
      );
    }

    case "sp500": {
      const lift = easeInOut(seg(p, 0.25, 0.7)) - easeInOut(seg(p, 0.82, 0.98));
      return (
        <g>
          {/* Treemap-style weighted blocks */}
          <rect
            x="56"
            y={58 - lift * 8}
            width="175"
            height="120"
            rx="14"
            fill={accent}
            fillOpacity={0.32 + lift * 0.22}
            stroke={accent}
            strokeWidth="1.8"
          />
          <text x="74" y={92 - lift * 8} fill={INK} fontSize="16" fontWeight="700">
            Largest leaders
          </text>
          <text x="74" y={114 - lift * 8} fill={INK2} fontSize="12">
            Higher weight · +3.0%
          </text>
          <text x="74" y={156 - lift * 8} fill={GREEN} fontSize="13" fontWeight="700">
            Pulls index higher ↑
          </text>

          <rect x="242" y="58" width="110" height="72" rx="12" fill={CARD} stroke={LINE} />
          <text x="297" y="98" textAnchor="middle" fill={INK2} fontSize="12" fontWeight="600">
            Mid-tier
          </text>

          <rect x="242" y="140" width="52" height="38" rx="8" fill={CARD} stroke={LINE} />
          <rect x="300" y="140" width="52" height="38" rx="8" fill={CARD} stroke={LINE} />

          {/* Small companies row */}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <rect
              key={i}
              x={56 + i * 37.5}
              y="190"
              width="31"
              height="34"
              rx="6"
              fill={i % 3 === 0 ? "rgba(252,165,165,0.16)" : CARD}
              stroke={LINE}
            />
          ))}
          <text x="204" y="248" textAnchor="middle" fill={INK3} fontSize="12">
            ~500 large U.S. companies sized by market cap
          </text>

          {/* Index result */}
          <g transform="translate(396, 86)">
            <rect width="188" height="132" rx="16" fill={CARD} stroke={accentBorder} strokeWidth="1.5" />
            <text x="94" y="36" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700" letterSpacing="0.08em">
              S&amp;P 500
            </text>
            <text x="94" y="82" textAnchor="middle" fill={GREEN} fontSize="34" fontWeight="700">
              +{(0.6 + lift * 1.4).toFixed(1)}%
            </text>
            <text x="94" y="108" textAnchor="middle" fill={INK2} fontSize="12">
              Weighted overall move
            </text>
          </g>
        </g>
      );
    }

    case "benchmark": {
      const t = easeOutCubic(seg(p, 0.08, 0.72));
      const xEnd = lerp(72, 444, t);
      const spY = lerp(224, 96, t);
      const myY = lerp(224, 152, t);
      const showGap = easeOutCubic(seg(p, 0.62, 0.85));
      return (
        <g>
          {/* Baseline */}
          <line x1="72" y1="224" x2="454" y2="224" stroke={LINE} strokeDasharray="4 4" />
          <text x="72" y="250" fill={INK3} fontSize="12">Jan 1</text>
          <text x="444" y="250" textAnchor="end" fill={INK3} fontSize="12">Dec 31 (Same 1-year period)</text>

          {/* Gap bracket cleanly between end points */}
          <g opacity={showGap}>
            <line x1="444" y1="104" x2="444" y2="144" stroke={AMBER} strokeWidth="2.5" strokeDasharray="3 3" />
          </g>

          {/* S&P 500 line */}
          <line x1="72" y1="224" x2={xEnd} y2={spY} stroke={accent} strokeWidth="3.5" strokeLinecap="round" />
          <circle cx={xEnd} cy={spY} r="5.5" fill={accent} />

          {/* Your stock line */}
          <line x1="72" y1="224" x2={xEnd} y2={myY} stroke={GREEN} strokeWidth="3.5" strokeLinecap="round" />
          <circle cx={xEnd} cy={myY} r="5.5" fill={GREEN} />

          {/* End labels in dedicated right column */}
          <text x={xEnd + 14} y={spY + 4} fill={accent} fontSize="13" fontWeight="700">
            S&amp;P 500 +{(9 * t).toFixed(0)}%
          </text>
          <text x={xEnd + 14} y={myY + 4} fill={GREEN} fontSize="13" fontWeight="700">
            Yours +{(6 * t).toFixed(0)}%
          </text>

          {/* Gap callout badge positioned cleanly above chart with no line overlap */}
          <g opacity={showGap}>
            <rect x="458" y="182" width="136" height="32" rx="8" fill="#171614" stroke={AMBER} strokeWidth="1.4" />
            <text x="526" y="202" textAnchor="middle" fill={AMBER} fontSize="12" fontWeight="700">
              Trailed by 3 pts
            </text>
          </g>
        </g>
      );
    }

    case "market-cap": {
      const reveal = easeOutCubic(seg(p, 0.2, 0.55));
      const compare = easeOutCubic(seg(p, 0.6, 0.85));
      return (
        <g>
          {/* Equation */}
          <g transform="translate(56, 54)">
            <rect width="150" height="84" rx="14" fill={CARD} stroke={LINE} />
            <text x="75" y="34" textAnchor="middle" fill={INK3} fontSize="11" fontWeight="700">SHARES</text>
            <text x="75" y="64" textAnchor="middle" fill={INK} fontSize="24" fontWeight="700">10M</text>
          </g>
          <text x="225" y="104" textAnchor="middle" fill={INK2} fontSize="24" fontWeight="700">×</text>
          <g transform="translate(244, 54)">
            <rect width="142" height="84" rx="14" fill={CARD} stroke={LINE} />
            <text x="71" y="34" textAnchor="middle" fill={INK3} fontSize="11" fontWeight="700">SHARE PRICE</text>
            <text x="71" y="64" textAnchor="middle" fill={INK} fontSize="24" fontWeight="700">$20</text>
          </g>
          <text x="405" y="104" textAnchor="middle" fill={INK2} fontSize="24" fontWeight="700">=</text>
          <g transform="translate(424, 54)" opacity={0.35 + reveal * 0.65}>
            <rect width="160" height="84" rx="14" fill={accentSoft} stroke={accent} strokeWidth="1.8" />
            <text x="80" y="34" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700">MARKET CAP</text>
            <text x="80" y="64" textAnchor="middle" fill={INK} fontSize="24" fontWeight="700">$200M</text>
          </g>

          {/* Size comparison bar */}
          <g transform="translate(56, 174)" opacity={0.3 + compare * 0.7}>
            <text x="0" y="14" fill={INK2} fontSize="12" fontWeight="600">
              $100/share × 1M shares = $100M company
            </text>
            <rect x="0" y="24" width={220 * compare} height="16" rx="8" fill="rgba(255,255,255,0.22)" />

            <text x="0" y="64" fill={INK} fontSize="12" fontWeight="700">
              $20/share × 10M shares = $200M company (2× larger!)
            </text>
            <rect x="0" y="74" width={440 * compare} height="16" rx="8" fill={accent} />
          </g>
        </g>
      );
    }

    case "etf": {
      const pack = easeInOut(seg(p, 0.16, 0.58));
      const stocks = [
        { label: "AAPL", sx: 80, sy: 76, ex: 342, ey: 112 },
        { label: "MSFT", sx: 170, sy: 76, ex: 422, ey: 112 },
        { label: "AMZN", sx: 80, sy: 142, ex: 502, ey: 112 },
        { label: "NVDA", sx: 170, sy: 142, ex: 342, ey: 168 },
        { label: "GOOG", sx: 80, sy: 208, ex: 422, ey: 168 },
        { label: "META", sx: 170, sy: 208, ex: 502, ey: 168 },
      ];
      return (
        <g>
          {/* ETF Basket */}
          <rect x="316" y="62" width="272" height="186" rx="20" fill={accentSoft} stroke={accent} strokeWidth="2" />
          <text x="452" y="92" textAnchor="middle" fill={accent} fontSize="13" fontWeight="700" letterSpacing="0.08em">
            1 ETF SHARE = ALL INSIDE
          </text>
          <text x="452" y="232" textAnchor="middle" fill={INK2} fontSize="12">
            Buy once, own the whole basket
          </text>

          {/* Individual stocks flying into basket */}
          {stocks.map((s) => {
            const x = lerp(s.sx, s.ex, pack);
            const y = lerp(s.sy, s.ey, pack);
            return (
              <g key={s.label} transform={`translate(${x}, ${y})`}>
                <rect width="68" height="42" rx="10" fill="#181b22" stroke={accentBorder} strokeWidth="1.4" />
                <text x="34" y="26" textAnchor="middle" fill={INK} fontSize="12" fontWeight="700">
                  {s.label}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    case "return": {
      const growPrice = easeOutCubic(seg(p, 0.15, 0.48));
      const dropDiv = easeOutCubic(seg(p, 0.52, 0.78));
      const priceH = 120 + growPrice * 28;
      return (
        <g>
          {/* Starting bar */}
          <text x="150" y="246" textAnchor="middle" fill={INK2} fontSize="13">Start</text>
          <rect x="108" y="106" width="84" height="120" rx="10" fill={CARD} stroke={LINE} />
          <text x="150" y="172" textAnchor="middle" fill={INK} fontSize="20" fontWeight="700">$100</text>

          {/* Arrow */}
          <text x="242" y="172" textAnchor="middle" fill={INK3} fontSize="24">→</text>

          {/* Ending stack */}
          <text x="344" y="246" textAnchor="middle" fill={INK} fontSize="13" fontWeight="600">End</text>
          <rect x="302" y={226 - priceH} width="84" height={priceH} rx="10" fill={accentSoft} stroke={accent} strokeWidth="1.6" />
          <text x="344" y={226 - priceH + 30} textAnchor="middle" fill={INK} fontSize="18" fontWeight="700">
            ${Math.round(100 + growPrice * 5)}
          </text>
          <text x="344" y={226 - priceH + 48} textAnchor="middle" fill={INK2} fontSize="11">
            Price (+$5)
          </text>

          {/* Dividend block dropping on top */}
          <g transform={`translate(302, ${lerp(20, 226 - priceH - 36, dropDiv)})`} opacity={dropDiv}>
            <rect width="84" height="30" rx="8" fill={GREEN} fillOpacity="0.28" stroke={GREEN} />
            <text x="42" y="19" textAnchor="middle" fill={GREEN} fontSize="12" fontWeight="700">
              +$2 div
            </text>
          </g>

          {/* Summary pill */}
          <g transform="translate(430, 102)" opacity={0.35 + dropDiv * 0.65}>
            <rect width="164" height="106" rx="16" fill={CARD} stroke={accentBorder} />
            <text x="82" y="34" textAnchor="middle" fill={INK2} fontSize="11" fontWeight="700">TOTAL RETURN</text>
            <text x="82" y="72" textAnchor="middle" fill={GREEN} fontSize="34" fontWeight="700">+7%</text>
            <text x="82" y="94" textAnchor="middle" fill={INK2} fontSize="12">$100 → $107</text>
          </g>
        </g>
      );
    }

    case "diversification": {
      const shock = easeInOut(seg(p, 0.25, 0.55)) - easeInOut(seg(p, 0.82, 0.96));
      const singleDrop = shock * 62;
      const basketDrop = shock * 12;
      return (
        <g>
          {/* Left: 1 Stock */}
          <rect x="64" y="54" width="230" height="202" rx="16" fill={CARD} stroke={LINE} />
          <text x="179" y="84" textAnchor="middle" fill={INK2} fontSize="13" fontWeight="700">
            1 Stock Only
          </text>
          <rect
            x="134"
            y={104 + singleDrop}
            width="90"
            height={110 - singleDrop}
            rx="12"
            fill={shock > 0.2 ? "rgba(252,165,165,0.28)" : accentSoft}
            stroke={shock > 0.2 ? RED : accent}
            strokeWidth="1.8"
          />
          <text x="179" y="238" textAnchor="middle" fill={shock > 0.2 ? RED : INK2} fontSize="14" fontWeight="700">
            {shock > 0.2 ? `−${Math.round(shock * 45)}% hit` : "100% in one bet"}
          </text>

          {/* Right: Diversified */}
          <rect x="346" y="54" width="230" height="202" rx="16" fill={CARD} stroke={accentBorder} />
          <text x="461" y="84" textAnchor="middle" fill={INK} fontSize="13" fontWeight="700">
            Diversified (5 Sectors)
          </text>
          {[0, 1, 2, 3, 4].map((i) => {
            const isHit = i === 0;
            const h = isHit ? 110 - singleDrop * 0.85 : 110 - (i === 2 ? -6 * shock : 0);
            return (
              <rect
                key={i}
                x={368 + i * 38}
                y={214 - h}
                width="30"
                height={h}
                rx="7"
                fill={isHit && shock > 0.2 ? "rgba(252,165,165,0.35)" : accentSoft}
                stroke={isHit && shock > 0.2 ? RED : accent}
              />
            );
          })}
          <text x="461" y="238" textAnchor="middle" fill={GREEN} fontSize="14" fontWeight="700">
            {shock > 0.2 ? `Only −${Math.round(basketDrop * 0.6)}% overall` : "Risk spread out"}
          </text>
        </g>
      );
    }

    case "pe": {
      const count = Math.round(lerp(1, 20, easeOutCubic(seg(p, 0.15, 0.72))));
      return (
        <g>
          {/* Price bar */}
          <g transform="translate(68, 66)">
            <text x="72" y="14" textAnchor="middle" fill={INK2} fontSize="12" fontWeight="700">SHARE PRICE</text>
            <rect x="24" y="28" width="96" height="148" rx="14" fill={accentSoft} stroke={accent} strokeWidth="2" />
            <text x="72" y="110" textAnchor="middle" fill={INK} fontSize="28" fontWeight="700">$60</text>
          </g>

          <text x="236" y="164" textAnchor="middle" fill={INK3} fontSize="24" fontWeight="700">÷</text>

          {/* 20 earnings blocks */}
          <g transform="translate(264, 66)">
            <text x="100" y="14" textAnchor="middle" fill={INK2} fontSize="12" fontWeight="700">
              $3 PROFIT PER YEAR ({count}×)
            </text>
            {Array.from({ length: 20 }).map((_, i) => {
              const col = i % 5;
              const row = Math.floor(i / 5);
              const active = i < count;
              return (
                <rect
                  key={i}
                  x={col * 40}
                  y={32 + row * 36}
                  width="34"
                  height="28"
                  rx="6"
                  fill={active ? accent : CARD}
                  fillOpacity={active ? 0.78 : 1}
                  stroke={active ? "#fff" : LINE}
                  strokeOpacity={active ? 0.3 : 1}
                />
              );
            })}
          </g>

          {/* Result */}
          <g transform="translate(486, 102)">
            <rect width="108" height="108" rx="16" fill={CARD} stroke={accentBorder} />
            <text x="54" y="36" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700">P/E RATIO</text>
            <text x="54" y="76" textAnchor="middle" fill={INK} fontSize="32" fontWeight="700">
              {count}×
            </text>
          </g>
        </g>
      );
    }

    case "revenue": {
      const sold = Math.round(lerp(12, 100, easeOutCubic(seg(p, 0.1, 0.75))));
      const total = sold * 20;
      return (
        <g>
          {/* Sales flow */}
          <g transform="translate(64, 86)">
            <rect width="210" height="136" rx="16" fill={CARD} stroke={LINE} />
            <text x="22" y="34" fill={INK3} fontSize="11" fontWeight="700">SHOP REGISTER</text>
            <text x="22" y="72" fill={INK} fontSize="24" fontWeight="700">{sold} items sold</text>
            <text x="22" y="100" fill={INK2} fontSize="14">× $20 per item</text>
          </g>

          {/* Flowing dots */}
          {[0, 1, 2].map((i) => {
            const x = lerp(286, 364, (p * 2 + i * 0.33) % 1);
            return <circle key={i} cx={x} cy="154" r="5" fill={accent} />;
          })}

          {/* Revenue bucket */}
          <g transform="translate(376, 70)">
            <rect width="204" height="168" rx="18" fill={CARD} stroke={accentBorder} strokeWidth="1.8" />
            <rect
              x="16"
              y={152 - (sold / 100) * 86}
              width="172"
              height={(sold / 100) * 86}
              rx="10"
              fill={accentSoft}
            />
            <text x="102" y="34" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700" letterSpacing="0.08em">
              TOTAL REVENUE
            </text>
            <text x="102" y="114" textAnchor="middle" fill={INK} fontSize="34" fontWeight="700">
              ${total.toLocaleString()}
            </text>
            <text x="102" y="142" textAnchor="middle" fill={INK2} fontSize="12">
              Before any expenses
            </text>
          </g>
        </g>
      );
    }

    case "income": {
      const s1 = easeOutCubic(seg(p, 0.08, 0.34));
      const s2 = easeOutCubic(seg(p, 0.36, 0.62));
      const s3 = easeOutCubic(seg(p, 0.64, 0.88));
      const bars = [
        { label: "Revenue", val: "$100", h: 160 * s1, y: 224 - 160 * s1, color: "rgba(255,255,255,0.22)" },
        { label: "Running costs", val: "−$70", h: 112 * s1, y: 64, color: "rgba(252,165,165,0.35)" },
        { label: "Operating inc.", val: "$30", h: 48 * s2, y: 224 - 48 * s2, color: AMBER },
        { label: "Interest & tax", val: "−$10", h: 16 * s2, y: 176, color: "rgba(252,165,165,0.35)" },
        { label: "Net income", val: "$20", h: 32 * s3, y: 224 - 32 * s3, color: GREEN },
      ];
      return (
        <g>
          <line x1="52" y1="224" x2="588" y2="224" stroke={LINE} />
          {bars.map((b, idx) => {
            const x = 68 + idx * 106;
            return (
              <g key={b.label}>
                <rect x={x} y={b.y} width="74" height={Math.max(4, b.h)} rx="8" fill={b.color} />
                <text x={x + 37} y={b.y - 10} textAnchor="middle" fill={INK} fontSize="14" fontWeight="700">
                  {b.val}
                </text>
                <text x={x + 37} y="248" textAnchor="middle" fill={INK2} fontSize="11">
                  {b.label}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    case "profit-margin": {
      const split = easeInOut(seg(p, 0.2, 0.65));
      const costW = 400 * 0.8;
      const profW = 400 * 0.2;
      return (
        <g>
          <text x="120" y="92" fill={INK2} fontSize="13" fontWeight="600">
            Every $100 in sales
          </text>
          <rect
            x={120 - split * 12}
            y="112"
            width={costW}
            height="68"
            rx="12"
            fill="rgba(255,255,255,0.12)"
            stroke={LINE}
          />
          <text x={120 - split * 12 + costW / 2} y="152" textAnchor="middle" fill={INK2} fontSize="16" fontWeight="600">
            $80 Expenses
          </text>

          <rect
            x={120 + costW + split * 16}
            y="112"
            width={profW}
            height="68"
            rx="12"
            fill={accent}
            fillOpacity="0.85"
          />
          <text x={120 + costW + split * 16 + profW / 2} y="152" textAnchor="middle" fill="#0b0f14" fontSize="16" fontWeight="800">
            $20
          </text>

          <g opacity={0.35 + split * 0.65}>
            <text x="320" y="224" textAnchor="middle" fill={INK} fontSize="22" fontWeight="700">
              20% Net Profit Margin
            </text>
            <text x="320" y="248" textAnchor="middle" fill={INK2} fontSize="13">
              20¢ kept as profit from every $1.00 sold
            </text>
          </g>
        </g>
      );
    }

    case "diluted-eps": {
      const dilute = easeInOut(seg(p, 0.3, 0.72));
      const shares = Math.round(lerp(45, 50, dilute));
      const eps = (100 / shares).toFixed(2);
      return (
        <g>
          <rect x="64" y="64" width="512" height="58" rx="14" fill={accentSoft} stroke={accentBorder} />
          <text x="320" y="99" textAnchor="middle" fill={INK} fontSize="20" fontWeight="700">
            $100M Total Profit
          </text>

          <text x="320" y="148" textAnchor="middle" fill={INK2} fontSize="13">
            Divided across {shares}M shares {dilute > 0.4 ? "(including employee stock awards)" : "(basic shares)"}
          </text>

          {/* Share blocks */}
          {Array.from({ length: 10 }).map((_, i) => {
            const isExtra = i >= 9;
            return (
              <rect
                key={i}
                x={82 + i * 48}
                y="164"
                width="40"
                height="24"
                rx="6"
                fill={isExtra ? AMBER : CARD}
                fillOpacity={isExtra ? dilute * 0.85 : 1}
                stroke={isExtra ? AMBER : LINE}
                strokeOpacity={isExtra ? dilute : 1}
              />
            );
          })}

          <text x="320" y="236" textAnchor="middle" fill={INK} fontSize="28" fontWeight="700">
            ${eps} <tspan fontSize="16" fill={INK2}>per share</tspan>
          </text>
        </g>
      );
    }

    case "fcf": {
      const flow = easeOutCubic(seg(p, 0.18, 0.75));
      return (
        <g>
          {/* Operating Cash */}
          <rect x="56" y="72" width="150" height="164" rx="16" fill={CARD} stroke={LINE} />
          <text x="131" y="102" textAnchor="middle" fill={INK2} fontSize="12" fontWeight="700">CASH IN</text>
          <text x="131" y="156" textAnchor="middle" fill={INK} fontSize="34" fontWeight="700">$100</text>
          <text x="131" y="182" textAnchor="middle" fill={INK3} fontSize="11">From operations</text>

          {/* Top branch: Capex */}
          <path d="M 206 124 C 260 124, 280 96, 344 96" fill="none" stroke={RED} strokeWidth="3" strokeDasharray="6 4" strokeDashoffset={-p * 40} />
          <g transform="translate(348, 60)" opacity={0.35 + flow * 0.65}>
            <rect width="236" height="72" rx="14" fill="rgba(252,165,165,0.12)" stroke={RED} />
            <text x="18" y="30" fill={RED} fontSize="12" fontWeight="700">−$30 CAPEX</text>
            <text x="18" y="52" fill={INK2} fontSize="12">Equipment, servers, buildings</text>
          </g>

          {/* Bottom branch: Free Cash Flow */}
          <path d="M 206 184 C 260 184, 280 202, 344 202" fill="none" stroke={GREEN} strokeWidth="3.5" strokeDasharray="6 4" strokeDashoffset={-p * 40} />
          <g transform="translate(348, 154)" opacity={0.35 + flow * 0.65}>
            <rect width="236" height="90" rx="16" fill={accentSoft} stroke={accent} strokeWidth="1.8" />
            <text x="18" y="32" fill={accent} fontSize="12" fontWeight="700">FREE CASH FLOW</text>
            <text x="18" y="68" fill={INK} fontSize="30" fontWeight="700">$70 Left Over</text>
          </g>
        </g>
      );
    }

    case "capex-intensity": {
      const fill = easeOutCubic(seg(p, 0.15, 0.7));
      return (
        <g>
          {/* Asset-light */}
          <text x="72" y="90" fill={INK} fontSize="14" fontWeight="700">Software company (Asset-light)</text>
          <rect x="72" y="104" width="496" height="36" rx="10" fill={CARD} stroke={LINE} />
          <rect x="72" y="104" width={496 * 0.05 * fill} height="36" rx="10" fill={GREEN} />
          <text x="568" y="90" textAnchor="end" fill={GREEN} fontSize="13" fontWeight="700">5% Capex intensity</text>

          {/* Capital-heavy */}
          <text x="72" y="182" fill={INK} fontSize="14" fontWeight="700">Equipment-heavy company</text>
          <rect x="72" y="196" width="496" height="36" rx="10" fill={CARD} stroke={LINE} />
          <rect x="72" y="196" width={496 * 0.2 * fill} height="36" rx="10" fill={accent} />
          <text x="568" y="182" textAnchor="end" fill={accent} fontSize="13" fontWeight="700">$20 / $100 = 20% Capex</text>
          <text x="320" y="264" textAnchor="middle" fill={INK3} fontSize="12">
            Shows how much of revenue goes straight back into long-lived equipment
          </text>
        </g>
      );
    }

    case "ttm": {
      const slide = easeInOut(seg(p, 0.42, 0.72));
      const quarters = [
        { q: "Q1", v: 18 },
        { q: "Q2", v: 20 },
        { q: "Q3", v: 25 },
        { q: "Q4", v: 30 },
        { q: "Q1’", v: 35 },
      ];
      const windowX = lerp(68, 174, slide);
      const ttmSum = slide > 0.5 ? 110 : 93;
      return (
        <g>
          {/* Rolling 4-quarter highlight box */}
          <rect x={windowX - 8} y="76" width="424" height="106" rx="16" fill={accentSoft} stroke={accent} strokeWidth="2" />
          <text x={windowX + 204} y="62" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700" letterSpacing="0.08em">
            4-QUARTER TTM WINDOW
          </text>

          {quarters.map((item, i) => {
            const x = 68 + i * 106;
            const inWin = slide > 0.5 ? i >= 1 : i <= 3;
            return (
              <g key={item.q} opacity={inWin ? 1 : 0.3}>
                <rect x={x} y="92" width="90" height="74" rx="12" fill="#141820" stroke={LINE} />
                <text x={x + 45} y="118" textAnchor="middle" fill={INK2} fontSize="12" fontWeight="700">{item.q}</text>
                <text x={x + 45} y="148" textAnchor="middle" fill={INK} fontSize="22" fontWeight="700">${item.v}</text>
              </g>
            );
          })}

          <text x="320" y="232" textAnchor="middle" fill={INK} fontSize="24" fontWeight="700">
            TTM Revenue = ${ttmSum}
          </text>
          <text x="320" y="256" textAnchor="middle" fill={INK2} fontSize="12">
            Always adds the latest 4 reported quarters
          </text>
        </g>
      );
    }

    case "valuation": {
      const reveal = easeOutCubic(seg(p, 0.25, 0.65));
      return (
        <g>
          {/* Stock A */}
          <rect x="66" y="60" width="234" height="190" rx="18" fill={CARD} stroke={GREEN} strokeWidth="1.6" />
          <text x="183" y="92" textAnchor="middle" fill={INK2} fontSize="13" fontWeight="700">COMPANY A</text>
          <text x="183" y="132" textAnchor="middle" fill={INK} fontSize="30" fontWeight="700">$50 Price</text>
          <text x="183" y="164" textAnchor="middle" fill={INK2} fontSize="14">Earns $5 / share</text>
          <rect x="118" y="186" width="130" height="36" rx="10" fill="rgba(110,231,183,0.18)" opacity={reveal} />
          <text x="183" y="209" textAnchor="middle" fill={GREEN} fontSize="16" fontWeight="700" opacity={reveal}>
            10× P/E
          </text>

          {/* Stock B */}
          <rect x="340" y="60" width="234" height="190" rx="18" fill={CARD} stroke={accentBorder} strokeWidth="1.6" />
          <text x="457" y="92" textAnchor="middle" fill={INK2} fontSize="13" fontWeight="700">COMPANY B</text>
          <text x="457" y="132" textAnchor="middle" fill={INK} fontSize="30" fontWeight="700">$50 Price</text>
          <text x="457" y="164" textAnchor="middle" fill={INK2} fontSize="14">Earns $2 / share</text>
          <rect x="392" y="186" width="130" height="36" rx="10" fill={accentSoft} opacity={reveal} />
          <text x="457" y="209" textAnchor="middle" fill={accent} fontSize="16" fontWeight="700" opacity={reveal}>
            25× P/E
          </text>
        </g>
      );
    }

    case "adjusted-pe": {
      const lift = easeInOut(seg(p, 0.28, 0.68));
      return (
        <g>
          {/* Normal earnings */}
          <rect x="108" y="136" width="144" height="100" rx="12" fill={accentSoft} stroke={accent} strokeWidth="1.8" />
          <text x="180" y="180" textAnchor="middle" fill={INK} fontSize="22" fontWeight="700">$3.00</text>
          <text x="180" y="204" textAnchor="middle" fill={INK2} fontSize="12">Normal profit</text>

          {/* One-time gain floating away */}
          <g transform={`translate(0, ${-lift * 46})`} opacity={1 - lift * 0.8}>
            <rect x="108" y="84" width="144" height="44" rx="10" fill="rgba(252,211,77,0.22)" stroke={AMBER} strokeDasharray="4 3" />
            <text x="180" y="110" textAnchor="middle" fill={AMBER} fontSize="12" fontWeight="700">
              +$1 One-time gain
            </text>
          </g>

          {/* Arrow + clean result */}
          <text x="300" y="176" textAnchor="middle" fill={INK3} fontSize="24">→</text>
          <g transform="translate(344, 88)">
            <rect width="232" height="148" rx="18" fill={CARD} stroke={accentBorder} strokeWidth="1.6" />
            <text x="116" y="36" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700">ADJUSTED TTM P/E</text>
            <text x="116" y="84" textAnchor="middle" fill={INK} fontSize="34" fontWeight="700">
              {lift > 0.45 ? "20×" : "15×"}
            </text>
            <text x="116" y="114" textAnchor="middle" fill={INK2} fontSize="13">
              {lift > 0.45 ? "$60 ÷ $3 clean EPS" : "$60 ÷ $4 (distorted)"}
            </text>
          </g>
        </g>
      );
    }

    case "forward-pe": {
      const scan = easeInOut(seg(p, 0.35, 0.72));
      return (
        <g>
          {/* Timeline divider */}
          <line x1="320" y1="54" x2="320" y2="254" stroke={LINE} strokeDasharray="5 5" />
          <rect x="284" y="42" width="72" height="24" rx="12" fill="#181b22" stroke={LINE} />
          <text x="320" y="58" textAnchor="middle" fill={INK2} fontSize="11" fontWeight="700">TODAY</text>

          {/* Past */}
          <g opacity={1 - scan * 0.45}>
            <rect x="64" y="92" width="220" height="136" rx="16" fill={CARD} stroke={LINE} />
            <text x="174" y="124" textAnchor="middle" fill={INK3} fontSize="12" fontWeight="700">LAST YEAR (TRAILING)</text>
            <text x="174" y="166" textAnchor="middle" fill={INK} fontSize="30" fontWeight="700">20× P/E</text>
            <text x="174" y="196" textAnchor="middle" fill={INK2} fontSize="13">$60 ÷ $3 past EPS</text>
          </g>

          {/* Future */}
          <g opacity={0.45 + scan * 0.55}>
            <rect x="356" y="92" width="220" height="136" rx="16" fill={accentSoft} stroke={accent} strokeWidth="1.8" />
            <text x="466" y="124" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700">NEXT YEAR (FORWARD)</text>
            <text x="466" y="166" textAnchor="middle" fill={INK} fontSize="30" fontWeight="700">15× P/E</text>
            <text x="466" y="196" textAnchor="middle" fill={INK2} fontSize="13">$60 ÷ $4 expected EPS</text>
          </g>
        </g>
      );
    }

    case "ev-nopat": {
      const combine = easeOutCubic(seg(p, 0.25, 0.65));
      return (
        <g>
          <g transform="translate(56, 62)">
            <rect width="128" height="68" rx="12" fill={CARD} stroke={LINE} />
            <text x="64" y="28" textAnchor="middle" fill={INK3} fontSize="11">MARKET CAP</text>
            <text x="64" y="52" textAnchor="middle" fill={INK} fontSize="18" fontWeight="700">$400M</text>
          </g>
          <text x="202" y="102" textAnchor="middle" fill={INK2} fontSize="20" fontWeight="700">+</text>
          <g transform="translate(220, 62)">
            <rect width="110" height="68" rx="12" fill="rgba(252,165,165,0.12)" stroke={RED} />
            <text x="55" y="28" textAnchor="middle" fill={RED} fontSize="11">DEBT</text>
            <text x="55" y="52" textAnchor="middle" fill={INK} fontSize="18" fontWeight="700">$150M</text>
          </g>
          <text x="348" y="102" textAnchor="middle" fill={INK2} fontSize="20" fontWeight="700">−</text>
          <g transform="translate(366, 62)">
            <rect width="104" height="68" rx="12" fill="rgba(110,231,183,0.12)" stroke={GREEN} />
            <text x="52" y="28" textAnchor="middle" fill={GREEN} fontSize="11">CASH</text>
            <text x="52" y="52" textAnchor="middle" fill={INK} fontSize="18" fontWeight="700">$50M</text>
          </g>
          <text x="488" y="102" textAnchor="middle" fill={INK2} fontSize="20" fontWeight="700">=</text>
          <g transform="translate(504, 62)">
            <rect width="84" height="68" rx="12" fill={accentSoft} stroke={accent} />
            <text x="42" y="28" textAnchor="middle" fill={accent} fontSize="11">EV</text>
            <text x="42" y="52" textAnchor="middle" fill={INK} fontSize="18" fontWeight="700">$500M</text>
          </g>

          <g transform="translate(144, 166)" opacity={0.3 + combine * 0.7}>
            <rect width="352" height="82" rx="16" fill={CARD} stroke={accentBorder} strokeWidth="1.6" />
            <text x="176" y="34" textAnchor="middle" fill={INK2} fontSize="13">
              $500M Enterprise Value ÷ $50M NOPAT
            </text>
            <text x="176" y="66" textAnchor="middle" fill={accent} fontSize="26" fontWeight="700">
              10× EV / NOPAT
            </text>
          </g>
        </g>
      );
    }

    case "intrisal-valuation": {
      const markerX = lerp(320, 210, easeInOut(seg(p, 0.2, 0.65)));
      return (
        <g>
          {/* Historical range bar */}
          <text x="320" y="48" textAnchor="middle" fill={INK2} fontSize="13" fontWeight="600">
            Company’s own historical multiple range
          </text>
          <rect x="96" y="126" width="448" height="14" rx="7" fill={CARD} stroke={LINE} />
          {/* Fair value band */}
          <rect x="272" y="122" width="96" height="22" rx="8" fill="rgba(255,255,255,0.1)" stroke={LINE} />
          <line x1="320" y1="112" x2="320" y2="154" stroke={INK2} strokeWidth="2" strokeDasharray="3 3" />
          <text x="320" y="174" textAnchor="middle" fill={INK2} fontSize="12" fontWeight="700">
            Median 20×
          </text>

          {/* Today marker + clean pill above line */}
          <rect x={markerX - 66} y="74" width="132" height="30" rx="9" fill="#101815" stroke={GREEN} strokeWidth="1.4" />
          <text x={markerX} y="93" textAnchor="middle" fill={GREEN} fontSize="12.5" fontWeight="700">
            Today: {markerX < 250 ? "16× (−20%)" : "20×"}
          </text>
          <circle cx={markerX} cy="133" r="10" fill={GREEN} stroke="#0b0f14" strokeWidth="3" />

          {/* Weighting pill */}
          <rect x="136" y="206" width="368" height="44" rx="12" fill={CARD} stroke={accentBorder} />
          <text x="320" y="233" textAnchor="middle" fill={INK} fontSize="13" fontWeight="600">
            Intrisal blend: <tspan fill={accent} fontWeight="700">70% EV/NOPAT</tspan> + <tspan fill={accent} fontWeight="700">30% Adj. P/E</tspan>
          </text>
        </g>
      );
    }

    case "multiple-compression": {
      const compress = easeInOut(seg(p, 0.22, 0.72));
      const pe = Math.round(lerp(20, 15, compress));
      const price = 5 * pe;
      return (
        <g>
          {/* Constant earnings */}
          <rect x="64" y="84" width="150" height="136" rx="16" fill={CARD} stroke={LINE} />
          <text x="139" y="116" textAnchor="middle" fill={INK3} fontSize="11" fontWeight="700">EARNINGS (UNCHANGED)</text>
          <text x="139" y="162" textAnchor="middle" fill={GREEN} fontSize="34" fontWeight="700">$5</text>
          <text x="139" y="190" textAnchor="middle" fill={INK2} fontSize="12">per share</text>

          <text x="236" y="158" textAnchor="middle" fill={INK2} fontSize="22" fontWeight="700">×</text>

          {/* Shrinking multiple */}
          <rect x="258" y="84" width="142" height="136" rx="16" fill="rgba(252,165,165,0.12)" stroke={RED} />
          <text x="329" y="116" textAnchor="middle" fill={RED} fontSize="11" fontWeight="700">P/E FALLS</text>
          <text x="329" y="162" textAnchor="middle" fill={INK} fontSize="34" fontWeight="700">{pe}×</text>
          <text x="329" y="190" textAnchor="middle" fill={RED} fontSize="12">20× → 15×</text>

          <text x="422" y="158" textAnchor="middle" fill={INK2} fontSize="22" fontWeight="700">=</text>

          {/* Falling share price */}
          <rect x="444" y="84" width="138" height="136" rx="16" fill={accentSoft} stroke={accent} />
          <text x="513" y="116" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700">SHARE PRICE</text>
          <text x="513" y="162" textAnchor="middle" fill={INK} fontSize="34" fontWeight="700">${price}</text>
          <text x="513" y="190" textAnchor="middle" fill={INK2} fontSize="12">$100 → $75</text>
        </g>
      );
    }

    case "closing-price": {
      const t = easeOutCubic(seg(p, 0.08, 0.72));
      const pts: [number, number][] = [
        [74, 198],
        [140, 174],
        [205, 186],
        [270, 148],
        [335, 162],
        [405, 134],
        [475, 152],
        [540, 144],
      ];
      const maxIdx = Math.max(1, Math.floor(t * (pts.length - 1)));
      const d = pts
        .slice(0, maxIdx + 1)
        .map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x} ${y}`)
        .join(" ");
      const locked = t > 0.94;
      return (
        <g>
          <line x1="74" y1="226" x2="540" y2="226" stroke={LINE} />
          <text x="74" y="250" fill={INK3} fontSize="12">9:30 AM ($48)</text>
          <text x="540" y="250" textAnchor="end" fill={locked ? accent : INK3} fontSize="12" fontWeight="700">
            4:00 PM Close ($50)
          </text>
          <line x1="540" y1="70" x2="540" y2="226" stroke={locked ? accent : LINE} strokeDasharray="4 4" />
          <path d={d} fill="none" stroke={accent} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          {locked && (
            <g>
              <circle cx="540" cy="144" r="14" fill={accentSoft} />
              <circle cx="540" cy="144" r="6" fill={accent} stroke="#fff" strokeWidth="2" />
              <rect x="386" y="76" width="136" height="36" rx="10" fill="#131720" stroke={accent} strokeWidth="1.5" />
              <text x="454" y="99" textAnchor="middle" fill={INK} fontSize="13" fontWeight="700">
                Close: $50.00
              </text>
            </g>
          )}
        </g>
      );
    }

    case "moving-averages": {
      const t = easeOutCubic(seg(p, 0.08, 0.78));
      const clipW = 70 + t * 500;
      return (
        <g>
          <clipPath id="ma-clip">
            <rect x="60" y="40" width={clipW} height="220" />
          </clipPath>
          <line x1="66" y1="224" x2="574" y2="224" stroke={LINE} />
          <g clipPath="url(#ma-clip)">
            {/* Bumpy daily price */}
            <path
              d="M 70 190 L 110 165 L 145 182 L 185 135 L 220 156 L 260 112 L 300 132 L 345 96 L 385 118 L 430 82 L 475 104 L 520 74 L 566 86"
              fill="none"
              stroke="rgba(255,255,255,0.4)"
              strokeWidth="2"
            />
            {/* 50-day SMA (faster) */}
            <path
              d="M 70 184 Q 160 162, 240 140 T 410 108 T 566 86"
              fill="none"
              stroke={accent}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            {/* 200-day SMA (smoother) */}
            <path
              d="M 70 198 Q 220 182, 340 160 T 566 126"
              fill="none"
              stroke={AMBER}
              strokeWidth="3"
              strokeDasharray="6 4"
              strokeLinecap="round"
            />
          </g>
          {/* Legend */}
          <g transform="translate(80, 244)">
            <circle cx="6" cy="4" r="4" fill="rgba(255,255,255,0.45)" />
            <text x="16" y="8" fill={INK2} fontSize="12">Daily price</text>
            <circle cx="120" cy="4" r="4" fill={accent} />
            <text x="130" y="8" fill={accent} fontSize="12" fontWeight="700">50-day (faster)</text>
            <circle cx="268" cy="4" r="4" fill={AMBER} />
            <text x="278" y="8" fill={AMBER} fontSize="12" fontWeight="700">200-day (smoother)</text>
          </g>
        </g>
      );
    }

    case "timeframes": {
      const is1Y = p > 0.5;
      return (
        <g>
          {/* Timeframe pills */}
          <rect x="242" y="42" width="68" height="30" rx="15" fill={!is1Y ? accent : CARD} />
          <text x="276" y="61" textAnchor="middle" fill={!is1Y ? "#0b0f14" : INK2} fontSize="12" fontWeight="700">3M</text>
          <rect x="322" y="42" width="68" height="30" rx="15" fill={is1Y ? accent : CARD} />
          <text x="356" y="61" textAnchor="middle" fill={is1Y ? "#0b0f14" : INK2} fontSize="12" fontWeight="700">1Y</text>

          {/* Chart */}
          <rect x="74" y="86" width="492" height="160" rx="16" fill={CARD} stroke={LINE} />
          {!is1Y ? (
            <g>
              <path d="M 104 214 L 180 198 L 260 182 L 340 168 L 430 144 L 530 132" fill="none" stroke={GREEN} strokeWidth="3.5" strokeLinecap="round" />
              <text x="530" y="112" textAnchor="end" fill={GREEN} fontSize="15" fontWeight="700">+12% (3M)</text>
            </g>
          ) : (
            <g>
              <path d="M 104 126 L 190 144 L 270 176 L 350 218 L 440 198 L 530 178" fill="none" stroke={RED} strokeWidth="3.5" strokeLinecap="round" />
              <text x="530" y="112" textAnchor="end" fill={RED} fontSize="15" fontWeight="700">−14% (1Y)</text>
            </g>
          )}
          <text x="320" y="270" textAnchor="middle" fill={INK2} fontSize="12">
            Same stock, different story depending on zoom
          </text>
        </g>
      );
    }

    case "week-range": {
      const glide = easeInOut(seg(p, 0.15, 0.65));
      const x = lerp(170, 320, glide);
      const price = Math.round(lerp(88, 100, glide));
      return (
        <g>
          <text x="320" y="84" textAnchor="middle" fill={INK2} fontSize="13" fontWeight="600">
            Past 52 Weeks
          </text>

          {/* Range track */}
          <rect x="96" y="148" width="448" height="14" rx="7" fill={CARD} stroke={LINE} />
          <rect x="96" y="148" width={x - 96} height="14" rx="7" fill={accent} fillOpacity="0.65" />

          {/* Low & High labels */}
          <text x="96" y="190" fill={INK2} fontSize="14" fontWeight="700">$80 Low</text>
          <text x="544" y="190" textAnchor="end" fill={INK2} fontSize="14" fontWeight="700">$120 High</text>

          {/* Price marker */}
          <circle cx={x} cy="155" r="11" fill="#fff" stroke={accent} strokeWidth="4" />
          <rect x={x - 42} y="102" width="84" height="32" rx="10" fill={accentSoft} stroke={accent} />
          <text x={x} y="122" textAnchor="middle" fill={INK} fontSize="14" fontWeight="700">${price}</text>

          <text x="320" y="236" textAnchor="middle" fill={INK3} fontSize="12">
            {price === 100 ? "Right at the 50% midpoint of its yearly range" : "Tracking where today’s price sits between low and high"}
          </text>
        </g>
      );
    }

    case "intrisal-signal": {
      const c1 = easeOutCubic(seg(p, 0.1, 0.3));
      const c2 = easeOutCubic(seg(p, 0.3, 0.5));
      const c3 = easeOutCubic(seg(p, 0.5, 0.7));
      const done = easeOutCubic(seg(p, 0.7, 0.9));
      const checks = [
        { label: "Price vs. 50 & 200 MA", val: "Uptrend", active: c1 },
        { label: "Revenue Growth", val: "+14% YoY", active: c2 },
        { label: "Historical Valuation", val: "−18% Below Median", active: c3 },
      ];
      return (
        <g>
          {checks.map((item, idx) => {
            const y = 58 + idx * 66;
            return (
              <g key={item.label} opacity={0.35 + item.active * 0.65}>
                <rect x="56" y={y} width="268" height="50" rx="12" fill={CARD} stroke={item.active > 0.6 ? GREEN : LINE} />
                <text x="74" y={y + 22} fill={INK2} fontSize="11" fontWeight="700">{item.label}</text>
                <text x="74" y={y + 40} fill={INK} fontSize="14" fontWeight="700">{item.val}</text>
                <path
                  d={`M 326 ${y + 25} C 366 ${y + 25}, 378 150, 412 150`}
                  fill="none"
                  stroke={item.active > 0.6 ? GREEN : LINE}
                  strokeWidth="2"
                />
              </g>
            );
          })}

          <g transform="translate(416, 92)" opacity={0.3 + done * 0.7}>
            <rect width="168" height="116" rx="18" fill="rgba(110,231,183,0.16)" stroke={GREEN} strokeWidth="2" />
            <text x="84" y="38" textAnchor="middle" fill={INK2} fontSize="11" fontWeight="700" letterSpacing="0.08em">
              INTRISAL SIGNAL
            </text>
            <text x="84" y="80" textAnchor="middle" fill={GREEN} fontSize="32" fontWeight="800">
              Buy
            </text>
            <text x="84" y="102" textAnchor="middle" fill={INK2} fontSize="11">
              3 of 3 checks aligned
            </text>
          </g>
        </g>
      );
    }
  }
}
