"use client";

import { useSyncExternalStore } from "react";
import type { DiscipleId } from "@/config/disciples";
import { onlineNow, onOnline } from "@/lib/online-client";

const useOnline = () => useSyncExternalStore(onOnline, onlineNow, () => null);

const Dot = ({ blink }: { blink?: boolean }) => <span aria-hidden className={`h-[7px] w-[7px] shrink-0 rounded-full bg-[#3DDC84] shadow-[0_0_6px_#3DDC84]${blink ? " blink-dot" : ""}`} />;

/** 말풍선. 제자 카드의 쌓인 수 옆에 쓴다(초록 불은 지금 들어와 있는 사람 수로 읽혀 카드에는 쓰지 않는다) */
const Bubble = () => (
  <svg aria-hidden viewBox="0 0 16 16" className="h-[11px] w-[11px] shrink-0" fill="currentColor">
    <path d="M8 2.5c-3.3 0-6 2.1-6 4.75 0 1.5.87 2.84 2.23 3.71-.1.72-.42 1.4-.93 1.96-.17.18-.03.47.22.44 1.3-.15 2.37-.62 3.13-1.2.44.06.89.09 1.35.09 3.3 0 6-2.1 6-4.75S11.3 2.5 8 2.5z" />
  </svg>
);

/** 제자 이름 옆: 지금까지 그 제자의 대화창에 들어온 사람 수(가입하지 않은 사람도 센다. 실제로 센 수이고 쌓여 간다). 아직 없거나 받기 전이면 바로 물을 수 있다고만 적는다 */
export function DiscipleTalks({ who }: { who: DiscipleId }) {
  const n = useOnline()?.talks?.[who] ?? 0;
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] whitespace-nowrap text-[#A8E6C1]" data-testid="home-talks" data-n={n}>
      {n ? <Bubble /> : <Dot />}
      {n ? `${n.toLocaleString("ko-KR")}명 대화` : "상담 가능"}
    </span>
  );
}

/** "누구한테 물어볼래?" 옆: "N명 접속"과 깜빡이는 초록 불(문구·모양은 2027-01-02 사용자 지정). N은 그날(서울 날짜) 사이트에 들어온 사람이고 자정마다 새로 센다(지금 들어와 있는 사람 수가 아니다). 받기 전에는 아무것도 적지 않는다 */
export function VisitCount() {
  const n = useOnline()?.visited ?? 0;
  return n > 0 ? (
    <span className="flex shrink-0 items-center gap-1 text-[12px] whitespace-nowrap text-[#A8E6C1]" data-testid="home-visited">
      <Dot blink />
      {n.toLocaleString("ko-KR")}명 접속
    </span>
  ) : null;
}

/** 얼굴 위의 '인기' 딱지: 최근 7일 동안 첫 화면에서 가장 많이 눌린 제자 */
export function PopularSticker({ who }: { who: DiscipleId }) {
  return useOnline()?.popular === who ? (
    <span className="absolute -top-1.5 -left-1.5 -rotate-12 rounded-md bg-[#FFF6DF] px-1.5 py-px text-[12px] leading-snug font-semibold text-[#E01E26] shadow-[0_1px_4px_rgba(0,0,0,.45)]" data-testid="home-popular">
      인기
    </span>
  ) : null;
}
