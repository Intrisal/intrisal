import type { LearnLessonId } from "@/lib/learnDecks";

export function LearnCoverArt({ id, className }: { id: LearnLessonId; className?: string }) {
  const gradId = `cover-g-${id}`;
  const softId = `cover-s-${id}`;

  return (
    <svg
      viewBox="0 0 220 150"
      className={className}
      aria-hidden="true"
      fill="none"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--cover-art)" stopOpacity="var(--cover-fill-strong, .95)" />
          <stop offset="100%" stopColor="var(--cover-art)" stopOpacity="var(--cover-fill-soft, .22)" />
        </linearGradient>
        <linearGradient id={softId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--cover-art)" stopOpacity="var(--cover-fill-soft, .45)" />
          <stop offset="100%" stopColor="var(--cover-art)" stopOpacity="0.04" />
        </linearGradient>
      </defs>
      <CoverGlyph id={id} grad={`url(#${gradId})`} soft={`url(#${softId})`} />
    </svg>
  );
}

function CoverGlyph({ id, grad, soft }: { id: LearnLessonId; grad: string; soft: string }) {
  const stroke = "var(--cover-art)";

  switch (id) {
    /* 1. Investing 101 */
    case "stock":
      return (
        <g>
          {/* Whole company ring + detached glowing slice */}
          <circle cx="136" cy="74" r="46" stroke={stroke} strokeOpacity="0.35" strokeWidth="1.5" />
          <circle cx="136" cy="74" r="24" stroke={stroke} strokeOpacity="0.2" strokeWidth="1" />
          <path
            d="M 144 66 L 144 20 A 46 46 0 0 1 186 48 Z"
            fill={grad}
            stroke={stroke}
            strokeWidth="1.5"
          />
          <circle cx="136" cy="74" r="4" fill={stroke} fillOpacity="0.7" />
        </g>
      );

    case "index":
      return (
        <g>
          {/* 4 stock nodes converging into 1 index node */}
          {[28, 56, 84, 112].map((y, i) => (
            <g key={y}>
              <circle cx="72" cy={y} r="5.5" fill={soft} stroke={stroke} strokeOpacity="0.6" strokeWidth="1.4" />
              <path
                d={`M 78 ${y} C 112 ${y}, 118 70, 152 70`}
                stroke={stroke}
                strokeOpacity={0.3 + i * 0.14}
                strokeWidth="1.5"
              />
            </g>
          ))}
          <circle cx="164" cy="70" r="18" fill={soft} stroke={stroke} strokeWidth="1.8" />
          <circle cx="164" cy="70" r="7" fill={stroke} />
        </g>
      );

    case "sp500":
      return (
        <g>
          {/* Weighted treemap mosaic */}
          <rect x="74" y="20" width="66" height="62" rx="10" fill={grad} stroke={stroke} strokeWidth="1.4" />
          <rect x="148" y="20" width="44" height="36" rx="8" fill={soft} stroke={stroke} strokeOpacity="0.55" strokeWidth="1.2" />
          <rect x="148" y="62" width="20" height="20" rx="5" fill={soft} stroke={stroke} strokeOpacity="0.4" />
          <rect x="172" y="62" width="20" height="20" rx="5" fill={soft} stroke={stroke} strokeOpacity="0.4" />
          {[0, 1, 2, 3, 4].map((i) => (
            <rect
              key={i}
              x={74 + i * 24}
              y="90"
              width="19"
              height="18"
              rx="4"
              fill={soft}
              stroke={stroke}
              strokeOpacity={0.25 + i * 0.08}
            />
          ))}
        </g>
      );

    case "benchmark":
      return (
        <g>
          {/* Two racing trend lines with gap bracket */}
          <line x1="62" y1="112" x2="196" y2="112" stroke={stroke} strokeOpacity="0.2" strokeDasharray="3 3" />
          <path d="M 66 106 L 118 82 L 188 30" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M 66 106 L 122 92 L 188 64" stroke={stroke} strokeOpacity="0.48" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="188" y1="36" x2="188" y2="58" stroke={stroke} strokeDasharray="2.5 2.5" strokeWidth="1.8" />
          <circle cx="188" cy="30" r="4.5" fill={stroke} />
          <circle cx="188" cy="64" r="4" fill={soft} stroke={stroke} strokeWidth="1.5" />
        </g>
      );

    case "market-cap":
      return (
        <g>
          {/* Tall narrow high-price vs wide massive-cap block */}
          <rect x="78" y="34" width="22" height="78" rx="6" fill={soft} stroke={stroke} strokeOpacity="0.5" strokeWidth="1.3" />
          <rect x="112" y="54" width="80" height="58" rx="10" fill={grad} stroke={stroke} strokeWidth="1.5" />
          <line x1="112" y1="73" x2="192" y2="73" stroke="#fff" strokeOpacity="0.16" />
          <line x1="112" y1="92" x2="192" y2="92" stroke="#fff" strokeOpacity="0.16" />
          <line x1="138" y1="54" x2="138" y2="112" stroke="#fff" strokeOpacity="0.16" />
          <line x1="165" y1="54" x2="165" y2="112" stroke="#fff" strokeOpacity="0.16" />
        </g>
      );

    case "etf":
      return (
        <g>
          {/* Single rounded ETF container with 6 holdings inside */}
          <rect x="78" y="24" width="114" height="86" rx="16" fill={soft} stroke={stroke} strokeWidth="1.6" />
          {[0, 1, 2].map((col) =>
            [0, 1].map((row) => (
              <rect
                key={`${col}-${row}`}
                x={92 + col * 31}
                y={40 + row * 30}
                width="24"
                height="22"
                rx="6"
                fill={col === 1 && row === 0 ? grad : "rgba(255,255,255,0.08)"}
                stroke={stroke}
                strokeOpacity={col === 1 && row === 0 ? 0.95 : 0.4}
                strokeWidth="1.2"
              />
            ))
          )}
        </g>
      );

    case "return":
      return (
        <g>
          {/* Base investment + price gain + floating dividend orb */}
          <rect x="80" y="64" width="38" height="48" rx="8" fill={soft} stroke={stroke} strokeOpacity="0.4" />
          <rect x="134" y="48" width="44" height="64" rx="8" fill={grad} stroke={stroke} strokeWidth="1.4" />
          <circle cx="156" cy="28" r="11" fill={soft} stroke={stroke} strokeWidth="1.6" />
          <path d="M 156 23v10M151 28h10" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
        </g>
      );

    case "diversification":
      return (
        <g>
          {/* 5 pillars: 1 dipped slightly, 4 standing steady under shield arc */}
          <path d="M 74 38 Q 134 14 194 38" stroke={stroke} strokeOpacity="0.55" strokeWidth="1.8" strokeLinecap="round" />
          {[
            { x: 78, h: 36, dim: true },
            { x: 102, h: 64, dim: false },
            { x: 126, h: 72, dim: false },
            { x: 150, h: 60, dim: false },
            { x: 174, h: 68, dim: false },
          ].map((b) => (
            <rect
              key={b.x}
              x={b.x}
              y={114 - b.h}
              width="16"
              height={b.h}
              rx="5"
              fill={b.dim ? soft : grad}
              fillOpacity={b.dim ? 0.45 : 0.9}
              stroke={stroke}
              strokeOpacity={b.dim ? 0.35 : 0.8}
            />
          ))}
        </g>
      );

    case "pe":
      return (
        <g>
          {/* Tall price column vs stacked earnings slices */}
          <rect x="86" y="24" width="36" height="88" rx="9" fill={grad} stroke={stroke} strokeWidth="1.5" />
          <line x1="132" y1="68" x2="142" y2="68" stroke={stroke} strokeOpacity="0.5" strokeWidth="2" strokeLinecap="round" />
          {[0, 1, 2, 3].map((i) => (
            <rect
              key={i}
              x="150"
              y={94 - i * 20}
              width="38"
              height="14"
              rx="4"
              fill={soft}
              stroke={stroke}
              strokeOpacity={0.35 + i * 0.16}
            />
          ))}
        </g>
      );

    /* 2. Company Fundamentals */
    case "revenue":
      return (
        <g>
          {/* Inflow arcs pouring into top-line reservoir */}
          <path d="M 80 22 Q 112 22 124 54" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.8" />
          <path d="M 192 22 Q 160 22 148 54" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.8" />
          <path d="M 136 16 L 136 52" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <rect x="86" y="60" width="100" height="52" rx="12" fill={soft} stroke={stroke} strokeWidth="1.5" />
          <rect x="94" y="80" width="84" height="24" rx="7" fill={grad} />
        </g>
      );

    case "income":
      return (
        <g>
          {/* 4-step descending waterfall */}
          <rect x="66" y="26" width="24" height="86" rx="5" fill={soft} stroke={stroke} strokeOpacity="0.45" />
          <rect x="102" y="26" width="24" height="44" rx="5" fill={soft} stroke={stroke} strokeOpacity="0.3" strokeDasharray="3 2" />
          <rect x="138" y="70" width="24" height="42" rx="5" fill={grad} stroke={stroke} strokeOpacity="0.85" />
          <rect x="174" y="84" width="24" height="28" rx="5" fill={stroke} fillOpacity="0.9" />
          <line x1="90" y1="70" x2="138" y2="70" stroke={stroke} strokeOpacity="0.3" strokeDasharray="2 2" />
          <line x1="162" y1="84" x2="174" y2="84" stroke={stroke} strokeOpacity="0.3" strokeDasharray="2 2" />
        </g>
      );

    case "profit-margin":
      return (
        <g>
          {/* Horizontal dollar bar with glowing 20% slice broken off */}
          <rect x="66" y="54" width="88" height="34" rx="9" fill={soft} stroke={stroke} strokeOpacity="0.45" strokeWidth="1.3" />
          <rect x="164" y="48" width="32" height="46" rx="9" fill={grad} stroke={stroke} strokeWidth="1.6" />
          <line x1="66" y1="104" x2="196" y2="104" stroke={stroke} strokeOpacity="0.2" />
        </g>
      );

    case "diluted-eps":
      return (
        <g>
          {/* Central profit hub splitting to outer share nodes (fixed coords for SSR hydration) */}
          {[
            { x: 180, y: 68, extra: false },
            { x: 159, y: 104, extra: false },
            { x: 117, y: 104, extra: false },
            { x: 96, y: 68, extra: false },
            { x: 117, y: 32, extra: false },
            { x: 159, y: 32, extra: true },
          ].map((node) => (
            <g key={`${node.x}-${node.y}`}>
              <line
                x1="138"
                y1="68"
                x2={node.x}
                y2={node.y}
                stroke={stroke}
                strokeOpacity={node.extra ? 0.55 : 0.3}
                strokeDasharray={node.extra ? "3 2" : undefined}
              />
              <circle
                cx={node.x}
                cy={node.y}
                r="8"
                fill={node.extra ? "transparent" : soft}
                stroke={stroke}
                strokeDasharray={node.extra ? "3 2" : undefined}
                strokeWidth="1.5"
              />
            </g>
          ))}
          <circle cx="138" cy="68" r="15" fill={grad} stroke={stroke} strokeWidth="1.6" />
        </g>
      );

    case "fcf":
      return (
        <g>
          {/* Main cash river splitting off small capex branch */}
          <path d="M 62 72 H 116 C 138 72, 146 40, 190 40" stroke={stroke} strokeOpacity="0.42" strokeWidth="3" strokeLinecap="round" strokeDasharray="4 4" />
          <path d="M 62 72 H 118 C 140 72, 148 92, 190 92" stroke={stroke} strokeWidth="6" strokeLinecap="round" />
          <circle cx="190" cy="92" r="9" fill={grad} stroke={stroke} strokeWidth="1.6" />
          <circle cx="190" cy="40" r="5" fill={soft} stroke={stroke} strokeOpacity="0.6" />
        </g>
      );

    case "capex-intensity":
      return (
        <g>
          {/* Light bar vs heavy equipment bar */}
          <rect x="74" y="34" width="120" height="22" rx="7" fill={soft} stroke={stroke} strokeOpacity="0.35" />
          <rect x="74" y="34" width="18" height="22" rx="7" fill={stroke} fillOpacity="0.6" />

          <rect x="74" y="72" width="120" height="32" rx="8" fill={soft} stroke={stroke} strokeOpacity="0.55" />
          <rect x="74" y="72" width="54" height="32" rx="8" fill={grad} stroke={stroke} strokeWidth="1.4" />
          <line x1="92" y1="72" x2="92" y2="104" stroke="#fff" strokeOpacity="0.18" />
          <line x1="110" y1="72" x2="110" y2="104" stroke="#fff" strokeOpacity="0.18" />
        </g>
      );

    case "ttm":
      return (
        <g>
          {/* 4 quarter tiles with rolling arc above */}
          <path d="M 78 44 Q 134 16 188 44" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M 182 36 L 190 45 L 179 47" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          {[0, 1, 2, 3].map((i) => (
            <rect
              key={i}
              x={72 + i * 32}
              y="56"
              width="25"
              height="44"
              rx="6"
              fill={i === 3 ? grad : soft}
              stroke={stroke}
              strokeOpacity={0.35 + i * 0.2}
              strokeWidth="1.3"
            />
          ))}
        </g>
      );

    /* 3. Valuation */
    case "valuation":
      return (
        <g>
          {/* Minimalist balance scale */}
          <line x1="136" y1="30" x2="136" y2="108" stroke={stroke} strokeOpacity="0.5" strokeWidth="1.8" />
          <line x1="112" y1="108" x2="160" y2="108" stroke={stroke} strokeOpacity="0.5" strokeWidth="2" strokeLinecap="round" />
          <line x1="84" y1="54" x2="188" y2="38" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <circle cx="136" cy="46" r="4" fill={stroke} />
          <rect x="72" y="64" width="28" height="22" rx="6" fill={soft} stroke={stroke} strokeWidth="1.4" />
          <rect x="172" y="48" width="28" height="32" rx="6" fill={grad} stroke={stroke} strokeWidth="1.5" />
        </g>
      );

    case "adjusted-pe":
      return (
        <g>
          {/* Solid recurring core + dashed outlier lifting away */}
          <rect x="108" y="62" width="58" height="52" rx="10" fill={grad} stroke={stroke} strokeWidth="1.6" />
          <rect x="108" y="22" width="58" height="24" rx="7" fill={soft} stroke={stroke} strokeOpacity="0.7" strokeDasharray="4 3" strokeWidth="1.4" />
          <path d="M 137 54 L 137 48" stroke={stroke} strokeOpacity="0.6" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      );

    case "forward-pe":
      return (
        <g>
          {/* Today divider: past bars left, glowing projection cone right */}
          <line x1="126" y1="22" x2="126" y2="112" stroke={stroke} strokeOpacity="0.55" strokeDasharray="3 3" strokeWidth="1.6" />
          <rect x="76" y="72" width="16" height="36" rx="4" fill={soft} stroke={stroke} strokeOpacity="0.4" />
          <rect x="98" y="60" width="16" height="48" rx="4" fill={soft} stroke={stroke} strokeOpacity="0.55" />
          <path d="M 126 60 L 192 26 L 192 78 Z" fill={soft} />
          <path d="M 126 60 L 192 36" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeDasharray="5 4" />
          <circle cx="192" cy="36" r="5" fill={stroke} />
        </g>
      );

    case "ev-nopat":
      return (
        <g>
          {/* Stylized building/enterprise + debt & cash orbs */}
          <path d="M 102 52 L 138 24 L 174 52 V 106 H 102 Z" fill={grad} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="128" y="76" width="20" height="30" rx="4" fill="#0b0f14" fillOpacity="0.55" />
          <circle cx="76" cy="54" r="11" fill={soft} stroke={stroke} strokeOpacity="0.7" strokeWidth="1.3" />
          <path d="M 76 50v8M72 54h8" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="194" cy="54" r="11" fill={soft} stroke={stroke} strokeOpacity="0.7" strokeWidth="1.3" />
          <path d="M 190 54h8" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
        </g>
      );

    case "intrisal-valuation":
      return (
        <g>
          {/* Historical bell curve with median line + discount marker */}
          <path d="M 64 106 C 92 106, 108 32, 134 32 C 160 32, 176 106, 202 106" fill={soft} stroke={stroke} strokeWidth="1.8" />
          <line x1="134" y1="24" x2="134" y2="112" stroke={stroke} strokeOpacity="0.5" strokeDasharray="3 3" strokeWidth="1.5" />
          <circle cx="104" cy="74" r="7" fill={stroke} stroke="#0b0f14" strokeWidth="2" />
        </g>
      );

    case "multiple-compression":
      return (
        <g>
          {/* Downward chevrons compressing a multiple bar */}
          <path d="M 118 22 L 136 34 L 154 22" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M 122 36 L 136 46 L 150 36" stroke={stroke} strokeOpacity="0.65" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="92" y="56" width="88" height="54" rx="12" fill={soft} stroke={stroke} strokeOpacity="0.4" strokeDasharray="4 3" />
          <rect x="92" y="76" width="88" height="34" rx="10" fill={grad} stroke={stroke} strokeWidth="1.5" />
        </g>
      );

    /* 4. Reading the Graph */
    case "closing-price":
      return (
        <g>
          {/* Intraday line locking onto 4:00 PM vertical line */}
          <line x1="178" y1="22" x2="178" y2="114" stroke={stroke} strokeOpacity="0.55" strokeDasharray="3 3" strokeWidth="1.6" />
          <path d="M 68 92 L 96 76 L 118 86 L 144 52 L 164 66 L 178 58" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="178" cy="58" r="12" fill={soft} />
          <circle cx="178" cy="58" r="5" fill={stroke} />
        </g>
      );

    case "moving-averages":
      return (
        <g>
          {/* Fast 50-day wave + smooth 200-day arc */}
          <path d="M 64 98 L 90 78 L 114 88 L 142 52 L 166 64 L 196 32" stroke={stroke} strokeOpacity="0.3" strokeWidth="1.5" />
          <path d="M 64 94 Q 112 78, 144 58 T 196 36" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M 64 106 Q 126 96, 196 68" stroke={stroke} strokeOpacity="0.6" strokeWidth="2.2" strokeDasharray="5 4" strokeLinecap="round" />
        </g>
      );

    case "timeframes":
      return (
        <g>
          {/* Magnifying zoom circle focusing on a mini uptrend */}
          <path d="M 64 46 L 106 86 L 142 74 L 188 54" stroke={stroke} strokeOpacity="0.35" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="152" cy="64" r="32" fill={soft} stroke={stroke} strokeWidth="1.8" />
          <path d="M 130 74 L 148 64 L 172 48" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
          <line x1="175" y1="88" x2="194" y2="107" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
        </g>
      );

    case "week-range":
      return (
        <g>
          {/* Sleek horizontal range slider with midpoint diamond */}
          <line x1="70" y1="68" x2="196" y2="68" stroke={stroke} strokeOpacity="0.3" strokeWidth="6" strokeLinecap="round" />
          <line x1="70" y1="68" x2="136" y2="68" stroke={stroke} strokeWidth="6" strokeLinecap="round" />
          <circle cx="70" cy="68" r="5" fill={soft} stroke={stroke} />
          <circle cx="196" cy="68" r="5" fill={soft} stroke={stroke} />
          <rect x="128" y="60" width="16" height="16" rx="4" transform="rotate(45 136 68)" fill={stroke} stroke="#0b0f14" strokeWidth="2" />
        </g>
      );

    case "intrisal-signal":
      return (
        <g>
          {/* Three input dots feeding into a glowing signal diamond */}
          {[36, 68, 100].map((y) => (
            <g key={y}>
              <circle cx="82" cy={y} r="6" fill={soft} stroke={stroke} strokeWidth="1.5" />
              <path d={`M 90 ${y} C 118 ${y}, 122 68, 146 68`} stroke={stroke} strokeOpacity="0.5" strokeWidth="1.6" />
            </g>
          ))}
          <rect x="150" y="48" width="40" height="40" rx="10" transform="rotate(45 170 68)" fill={grad} stroke={stroke} strokeWidth="1.8" />
          <circle cx="170" cy="68" r="6" fill="#fff" fillOpacity="0.9" />
        </g>
      );
  }
}
