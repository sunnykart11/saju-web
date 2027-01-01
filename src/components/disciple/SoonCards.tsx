"use client";

import { useEffect, useState } from "react";

/** 아직 열지 않은 상품(2027-01-01 사용자 그림, 제목은 그림 안에 있다). 한 줄에 하나씩, 돈복이 위 */
export const SOON = [
  { id: "money", title: "돈복이 터지는 시기", img: "/soon/money.webp" },
  { id: "charm", title: "이성을 사로잡는 나만의 매력", img: "/soon/charm.webp" },
] as const;
export const SOON_MESSAGE = "오픈 준비 중이야";
const SHOW_MS = 2000;

/** 준비 중인 상품 카드: 그림이 카드를 다 채우고, 아직 열지 않은 티가 나게 색을 조금만 빼고 옅게 한다. 누르면 준비 중이라고 잠깐 알린다 */
export function SoonCards() {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  return (
    <ul className="mt-2.5 space-y-2.5">
      {SOON.map((p) => (
        <li key={p.id} className="relative">
          <button type="button" onClick={() => setShown(p.id)} className="pressable block aspect-[8/3] w-full overflow-hidden rounded-2xl border border-white/14" aria-label={`${p.title}, 오픈 준비 중`} data-testid="home-soon">
            {/* eslint-disable-next-line @next/next/no-img-element -- 정적 이미지(크기를 정해 두고 화면 아래라 늦게 받는다) */}
            <img src={p.img} alt="" width={1032} height={387} loading="lazy" className="h-full w-full object-cover opacity-90 grayscale-[25%]" />
          </button>
          {/* 안내가 뜬 동안에는 카드를 어둡게 해 그림 속 글과 겹쳐 읽히지 않게 한다 */}
          <span role="status" className={`pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl ${shown === p.id ? "bg-black/55" : ""}`}>
            {shown === p.id ? (
              <span className="screen-enter rounded-full bg-[#1d1330]/90 px-5 py-2.5 text-[15px] font-semibold text-[#F7EFDC] shadow-lg" data-testid="soon-message">
                {SOON_MESSAGE}
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
