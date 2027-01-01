"use client";

import { useSyncExternalStore } from "react";
import type { DiscipleId } from "@/config/disciples";
import { onlineNow, onOnline } from "@/lib/online-client";

const useOnline = () => useSyncExternalStore(onOnline, onlineNow, () => null);

const Dot = () => <span aria-hidden className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#3DDC84] shadow-[0_0_6px_#3DDC84]" />;

/** 제자 카드의 초록 불: 오늘 그 대화창에 다녀간 사람 수(실제로 센 수). 아직 없으면 숫자 대신 바로 물을 수 있다고만 적는다 */
export function DiscipleVisits({ who }: { who: DiscipleId }) {
  const n = useOnline()?.visits?.[who] ?? 0;
  return (
    <span className="mt-1 flex items-center gap-1 text-[11px] whitespace-nowrap text-[#A8E6C1]" data-testid="home-online" data-n={n}>
      <Dot />
      {n ? `오늘 ${n.toLocaleString("ko-KR")}명이 찾아왔어` : "상담 가능"}
    </span>
  );
}

/** "누구한테 물어볼래?" 옆의 초록 불: 오늘 하루에 사이트를 다녀간 사람 수(실제로 센 수). 받기 전에는 아무것도 적지 않는다 */
export function TodayVisits() {
  const n = useOnline()?.today ?? 0;
  return n > 0 ? (
    <span className="flex shrink-0 items-center gap-1 text-[12px] whitespace-nowrap text-[#A8E6C1]" data-testid="home-today">
      <Dot />
      오늘 다녀간 사람 {n.toLocaleString("ko-KR")}명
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
