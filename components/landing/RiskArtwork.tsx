import { useId } from "react";

export function RiskArtwork({ ticker }: { ticker: string }) {
  const light = useId();
  return (
    <svg viewBox="0 0 320 240" aria-hidden="true">
      <defs>
        <linearGradient id={light} x2="1" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="currentColor" />
        </linearGradient>
      </defs>
      {ticker === "NVDA" ? (
        <g transform="translate(160 115) scale(1 .66) rotate(45)">
          {Array.from({ length: 4 }, (_, side) => (
            <g key={side} transform={`rotate(${90 * side})`} stroke="currentColor" fill="none">
              {Array.from({ length: 11 }, (_, i) => (
                <path key={i} d={`M${i*12-60} 65v${34+Math.abs(i-5)*6}l${(i-5)*14} 46v110`} />
              ))}
            </g>
          ))}
          {[92,76,64,51].map((r, i) => (
            <rect key={r} x={-r} y={-r} width={2*r} height={2*r} rx="10"
              fill={i === 2 ? `url(#${light})` : "#10261f"} stroke="currentColor" strokeWidth="2" />
          ))}
          <path d="M-38-38H9V9H-38ZM16-38H38V9H16ZM-38 16H38V38H-38Z" fill={`url(#${light})`} />
        </g>
      ) : ticker === "AMZN" ? (
        <g>
          {[-40,40,120,200].map(y => <path key={y} d={`M0 ${y}l320 140`} stroke="currentColor" opacity=".4" />)}
          {["translate(-10 104) scale(.42)", "translate(220 -12) scale(.5)", "translate(62 16)"].map(transform => (
            <g key={transform} transform={transform}>
              <path d="M0 50 97 5 194 50 97 98Z" fill={`url(#${light})`} />
              <path d="M0 50 97 98V202L0 150Z" fill="currentColor" />
              <path d="M194 50 97 98V202L194 150Z" fill="#ae5425" />
              <path d="M39 32 59 23 156 69V109L136 119V79Z" fill="#482316" />
              <path d="M16 84 56 104V127L16 107Z" fill="#fff8db" />
              <path d="M18 129Q45 165 82 161" fill="none" stroke="#462315" strokeWidth="5" strokeLinecap="round" />
            </g>
          ))}
        </g>
      ) : (
        <g transform="rotate(-17 160 120)">
          {[0,1,2,3,4].map(i => <path key={i} d={`M-50 ${85+i*27}H380`} stroke="currentColor" opacity=".4" />)}
          <path d="M38 150 59 56Q72 48 85 76Q112 104 137 66L212 132Q226 145 268 147Q292 149 292 177H38Z" fill={`url(#${light})`} />
          <path d="M40 143Q142 130 197 156T296 166Q307 192 263 196H46Q24 190 40 143" fill="#fff7ec" />
          <path d="M48 166Q102 151 161 173M130 94l30-7m-16 21 32-7m-17 21 32-7" stroke="#482340" strokeWidth="7" strokeLinecap="round" fill="none" />
        </g>
      )}
    </svg>
  );
}
