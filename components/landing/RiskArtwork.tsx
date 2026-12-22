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
        <g>
          <defs>
            <linearGradient id={light + "-upper"} x2="0" y2="1">
              <stop stopColor="#ffb293" />
              <stop offset=".45" stopColor="#ff5442" />
              <stop offset="1" stopColor="#b91232" />
            </linearGradient>
            <radialGradient id={light + "-shadow"}>
              <stop stopColor="#100819" stopOpacity=".8" />
              <stop offset="1" stopColor="#100819" stopOpacity="0" />
            </radialGradient>
          </defs>
          <g fill="none" stroke="#ffab8c" strokeWidth="1.5" opacity=".36">
            {[0, 1, 2, 3, 4, 5].map(i => (
              <path key={i} transform={`translate(0 ${i * 18})`} d="M-20 74H60C174 74 175 -35 352 -35" />
            ))}
          </g>
          <ellipse cx="171" cy="193" rx="115" ry="19" fill={`url(#${light}-shadow)`} />
          <g transform="rotate(-12 160 112)" strokeLinejoin="round">
            {/* Outsole, foam wedge and recessed heel cushion */}
            <path fill="#28192a" d="M32 138L294 125Q296 152 243 163L220 168H146L133 162H94L83 167H45Q25 162 32 138Z" />
            <path fill="#ff8763" d="M45 159H86L81 165H50ZM153 162H181L179 168H156ZM188 162H219L216 168H189ZM227 160L258 152L254 160L229 166Z" />
            <path fill="#fff2dc" d="M31 120Q64 108 132 132C177 146 248 138 291 118Q300 132 280 144C231 169 173 161 131 156L43 155Q24 152 31 120Z" />
            <path fill="#e6b5a8" d="M34 135Q100 122 188 155L134 151L44 151Z" />
            <rect x="47" y="134" width="68" height="14" rx="7" fill="#391e32" />
            <path stroke="#ff8965" strokeWidth="6" strokeLinecap="round" d="M55 141H75M84 141H106" />
            {/* Padded collar and layered racing upper */}
            <path fill="#321b2f" d="M40 88L36 55L45 52L55 77L124 84L119 45Q127 34 139 46L182 94Z" />
            <path fill={`url(#${light}-upper)`} d="M31 123Q29 109 39 90L46 64Q49 54 65 63Q97 90 129 61L145 57L209 103Q223 110 260 111Q286 112 292 125C262 142 190 149 146 137Q84 117 31 123Z" />
            <path fill="#ffdfbc" d="M47 66Q51 55 65 63Q99 90 129 61L139 64Q103 103 64 73Z" />
            <path fill="#9e1731" d="M31 123Q30 106 39 90L50 82L96 124Q65 119 31 123ZM113 78L144 56L209 103L187 112Z" />
            <path fill="#ff7656" d="M184 139Q211 112 249 111Q282 110 292 125L270 132Q247 118 217 139Z" />
            <path fill="#fff8e7" d="M90 90C78 120 98 119 119 115L206 105L117 130C84 141 61 125 90 90Z" />
            <path d="M129 76L149 67M142 84L162 76M156 92L175 85M171 100L188 94" fill="none" stroke="#fff1dc" strokeWidth="5" strokeLinecap="round" />
          </g>
        </g>
      )}
    </svg>
  );
}
