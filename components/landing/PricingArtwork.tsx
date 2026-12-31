// Illustrative closing positions in chart coordinates.
const closes = [
  326, 308, 317, 289, 261, 272, 243, 213, 231, 218, 247, 258,
  233, 207, 165, 178, 141, 118, 153, 142, 171, 198, 183, 204,
  171, 142, 156, 113, 88, 104, 77, 59, 87, 68, 45,
];

export function PricingChart() {
  return (
    <svg className="pricing-art" viewBox="0 0 640 420" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <pattern id="pricing-grid" width="54" height="52" patternUnits="userSpaceOnUse">
          <path d="M54 0H0V52" fill="none" stroke="#ffdf93" strokeOpacity=".18" />
        </pattern>
        <radialGradient id="pricing-glow">
          <stop stopColor="#e79819" stopOpacity=".24" />
          <stop offset="1" stopColor="#e79819" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="pricing-volume" x2="0" y2="1">
          <stop stopColor="#faba44" stopOpacity=".56" />
          <stop offset="1" stopColor="#faba44" stopOpacity=".03" />
        </linearGradient>
      </defs>
      <ellipse cx="425" cy="175" rx="355" ry="235" fill="url(#pricing-glow)" />
      <rect width="640" height="420" fill="url(#pricing-grid)" />
      <g className="pricing-candles">
        {closes.map((close, index) => {
          const open = closes[index - 1] ?? 349;
          const high = Math.min(open, close);
          const low = Math.max(open, close);
          const rising = close < open;
          const volume = (low - high) * 2 + (index * 23) % 35;
          return (
            <g key={index} transform={`translate(${index * 18 + 9} 0)`} stroke="#ffd37b">
              <path d={`M0 ${high - 7 - index * 7 % 17} V${low + 8 + index * 11 % 18}`} strokeWidth="1.5" />
              <rect x="-5" y={high} width="10" height={low - high} rx="1"
                fill={rising ? "#ffca62" : "#342b1b"} strokeWidth="1.5" />
              <rect x="-5" y={420 - volume} width="10" height={volume} rx="1"
                fill="url(#pricing-volume)" stroke="none" />
            </g>
          );
        })}
      </g>
      <path className="pricing-average" pathLength="1" fill="none" stroke="#ffe2a1" strokeWidth="2.5"
        d="M0 355 C95 338 119 242 178 265 S264 203 322 185 S398 263 477 200 S548 118 640 103" />
    </svg>
  );
}

const previews = [
  {
    title: "Stock research",
    text: "Explore rule-based signals alongside five years of EV/NOPAT and adjusted TTM P/E history.",
    art: (
      <svg viewBox="0 0 300 120" fill="none">
        <path d="M0 100H300 M0 60H300 M0 20H300" stroke="#dad8ce" strokeDasharray="3 5" />
        <path d="M0 96 Q80 96 150 68 T300 37" stroke="#dda435" strokeWidth="2" />
        <path className="pricing-trace" d="M0 99L18 94 27 77 38 82 53 63 65 71 74 66 88 88 105 78 120 52 131 55 149 32 162 42 175 38 189 60 207 47 216 52 240 19 252 27 268 13 280 21 300 8" stroke="#238364" strokeWidth="3" strokeLinejoin="round" pathLength="1" />
      </svg>
    ),
  },
  {
    title: "Company financials",
    text: "Compare quarterly and trailing results, segment KPIs, dividends and SEC filing summaries where available.",
    art: <div className="pricing-bars">{[33, 46, 39, 58, 52, 70, 81, 73, 96].map(height => (
      <i key={height} style={{ height: height + "%" }} />
    ))}</div>,
  },
  {
    title: "Portfolio tools",
    text: "Simulate a portfolio, follow stocks on your watchlist and track your holdings privately.",
    art: <div className="pricing-ring" />,
  },
];

export function FeaturePreviews() {
  return (
    <div className="pricing-previews">
      {previews.map(({ title, text, art }) => (
        <article key={title}>
          <div className="pricing-visual" aria-hidden="true">{art}</div>
          <h3>{title}</h3>
          <p>{text}</p>
        </article>
      ))}
    </div>
  );
}
