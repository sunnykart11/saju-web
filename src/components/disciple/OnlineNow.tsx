"use client";

import { useSyncExternalStore } from "react";
import type { DiscipleId } from "@/config/disciples";
import { onlineNow, onOnline } from "@/lib/online-client";

const useOnline = () => useSyncExternalStore(onOnline, onlineNow, () => null);

const Dot = () => <span aria-hidden className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#3DDC84] shadow-[0_0_6px_#3DDC84]" />;

/** 제자 이름 옆의 초록 불: 지금 그 대화창을 열어 둔 사람 수. 아무도 없으면 숫자 대신 바로 물을 수 있다고만 적는다 */
export function DiscipleOnline({ who }: { who: DiscipleId }) {
  const n = useOnline()?.[who] ?? 0;
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] whitespace-nowrap text-[#A8E6C1]" data-testid="home-online" data-n={n}>
      <Dot />
      {n ? `${n}명 접속 중` : "상담 가능"}
    </span>
  );
}

/** 이만큼은 다녀가야 적는다(자정 직후의 "2명이 다녀갔어"는 보여 주지 않는다) */
const TODAY_MIN = 10;

/** 제자들 위의 초록 불: 오늘 하루에 사이트를 다녀간 사람 수(실제로 센 수) */
export function TodayVisits() {
  const n = useOnline()?.today ?? 0;
  return n >= TODAY_MIN ? (
    <span className="flex shrink-0 items-center gap-1 text-[12px] whitespace-nowrap text-[#A8E6C1]" data-testid="home-today">
      <Dot />
      오늘 하루에만 {n.toLocaleString("ko-KR")}명이 다녀갔어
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
