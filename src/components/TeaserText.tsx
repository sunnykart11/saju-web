"use client";

import { useEffect, useRef, useState } from "react";
import { SLOT_RE } from "@/config/chapter-teasers";

/** 슬롯 종류별 가짜 글자(진짜 값은 어디에도 없다). 같은 문장 안의 n번째 슬롯마다 길이를 달리해 그럴듯하게 보인다 */
const FAKE: Record<string, string[]> = {
  월: ["■월", "■■월"],
  연도: ["20■■년", "20■■년"],
  분야: ["■■", "■■■"],
  "핵심 단어": ["■■■■", "■■■■■", "■■■"],
};

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-2.5 w-2.5 shrink-0" fill="currentColor" aria-hidden>
      <path d="M8 1a3.5 3.5 0 0 0-3.5 3.5V6H4a1.5 1.5 0 0 0-1.5 1.5v5A1.5 1.5 0 0 0 4 14h8a1.5 1.5 0 0 0 1.5-1.5v-5A1.5 1.5 0 0 0 12 6h-.5V4.5A3.5 3.5 0 0 0 8 1Zm2 5H6V4.5a2 2 0 1 1 4 0V6Z" />
    </svg>
  );
}

/** 가림 칩: 흐린 ■ + 작은 자물쇠. 누르면 "결제하면 열려" 말풍선을 잠깐 보여 준다 */
function MaskChip({ slot, n, accent }: { slot: string; n: number; accent: string }) {
  const [tip, setTip] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const opts = FAKE[slot] ?? FAKE["핵심 단어"];
  return (
    <span className="relative inline-block align-baseline">
      <button
        type="button"
        onClick={() => {
          setTip(true);
          if (timer.current) window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setTip(false), 1600);
        }}
        aria-label="가려진 내용 · 결제하면 열려요"
        className="mx-[1px] inline-flex items-center gap-[3px] rounded-md px-1.5 py-[1px] align-baseline text-[0.92em]"
        style={{ background: "rgba(255,255,255,.09)", color: accent }}
      >
        <span className="select-none blur-[2.5px]" aria-hidden>{opts[n % opts.length]}</span>
        <LockIcon />
      </button>
      {tip ? (
        <span role="status" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-lg bg-black/85 px-2.5 py-1 text-[11.5px] text-white shadow-lg">
          결제하면 열려
        </span>
      ) : null}
    </span>
  );
}

/** "…[월]에…" 같은 맛보기 문장을 읽히는 글 + 가림 칩으로 그린다. 문장 자체는 흐리게 하지 않는다 */
export function TeaserText({ text, accent }: { text: string; accent: string }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(SLOT_RE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(<MaskChip key={at} slot={m[1]} n={n++} accent={accent} />);
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}
