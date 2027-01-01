/** 붉은 복주머니 그림(24시간 할인 창). 쓰고 싶은 그림이 생기면 이 파일만 바꾸면 된다 */
export function PouchArt({ className }: { className: string }) {
  const gold = { fill: "none", stroke: "url(#pouch-gold)", strokeLinecap: "round" } as const;
  return (
    <svg viewBox="0 0 220 226" className={className} role="img" aria-label="붉은 복주머니">
      <defs>
        <radialGradient id="pouch-body" cx="38%" cy="30%" r="78%">
          <stop offset="0" stopColor="#ff7059" />
          <stop offset=".45" stopColor="#dd2b30" />
          <stop offset="1" stopColor="#8d0f22" />
        </radialGradient>
        <linearGradient id="pouch-neck" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2533f" />
          <stop offset="1" stopColor="#a5152a" />
        </linearGradient>
        <linearGradient id="pouch-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff0b8" />
          <stop offset=".5" stopColor="#e9b949" />
          <stop offset="1" stopColor="#b97e1f" />
        </linearGradient>
      </defs>
      <ellipse cx="110" cy="217" rx="72" ry="7" fill="#000" opacity=".28" />
      {/* 주름 잡힌 입구 */}
      <path d="M82 92C70 74 58 56 60 36c8 7 16 5 22-4 6 9 15 10 21 1l7-9 7 9c6 9 15 8 21-1 6 9 14 11 22 4 2 20-10 38-22 56Z" fill="url(#pouch-neck)" />
      <path d="M82 32c-1 20 3 40 11 58M103 33c-2 20-2 40 2 57M117 33c2 20 2 40-2 57M138 32c1 20-3 40-11 58" fill="none" stroke="#7d0c1e" strokeOpacity=".5" strokeWidth="2.4" strokeLinecap="round" />
      {/* 몸통 */}
      <path d="M83 92C50 103 21 136 22 171c1 34 42 45 88 45s87-11 88-45c1-35-28-68-61-79Z" fill="url(#pouch-body)" />
      <path d="M89 98c-9 14-17 27-22 41M101 99c-3 11-6 20-7 29M119 99c3 11 6 20 7 29M131 98c9 14 17 27 22 41" fill="none" stroke="#7d0c1e" strokeOpacity=".42" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M40 152c5-17 15-30 28-39" fill="none" stroke="#fff" strokeOpacity=".38" strokeWidth="7" strokeLinecap="round" />
      {/* 금빛 무늬 */}
      <circle cx="110" cy="166" r="33" fill="#a5152a" fillOpacity=".55" stroke="url(#pouch-gold)" strokeWidth="3" />
      <circle cx="110" cy="166" r="27.5" fill="none" stroke="url(#pouch-gold)" strokeWidth="1" />
      <text x="110" y="179" textAnchor="middle" fontSize="36" fontWeight="700" fill="url(#pouch-gold)" className="font-serif">
        복
      </text>
      {/* 끈: 목을 두르고 나비 모양으로 묶어 양옆으로 늘어뜨린다 */}
      <path d="M102 97C86 112 70 118 56 120M118 97c16 15 32 21 46 23" strokeWidth="4.5" {...gold} />
      <path d="M80 88c18 8 42 8 60 0" strokeWidth="9" {...gold} />
      <path d="M108 93C96 76 72 74 70 87c-2 13 24 16 38 6ZM112 93c12-17 36-19 38-6 2 13-24 16-38 6Z" strokeWidth="4.5" {...gold} />
      <circle cx="110" cy="93" r="8" fill="url(#pouch-gold)" stroke="#8a5a12" strokeOpacity=".5" />
      {[54, 166].map((x) => (
        <g key={x}>
          <circle cx={x} cy="123" r="5.5" fill="#e0353a" stroke="url(#pouch-gold)" strokeWidth="2" />
          <path d={`M${x - 5} 129h10l3 27h-16Z`} fill="url(#pouch-gold)" />
          <path d={`M${x - 2} 131l-1.5 24M${x + 2} 131l1.5 24`} stroke="#8a5a12" strokeOpacity=".55" strokeWidth="1" />
        </g>
      ))}
    </svg>
  );
}
