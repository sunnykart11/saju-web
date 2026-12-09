"use client";

import { HyeanVideo } from "./HyeanVideo";
import { WaitingBubble } from "./WaitingBubble";
import { waitingLines, type ElementKey } from "@/config/waiting-lines";

/**
 * 결제 후 리포트 대기 화면의 영상 칸: 영상은 그대로 반복하고, 말풍선 문구를 위에 얹는다(진행 표시는 영상 아래라 겹치지 않는다).
 * ReportView와 개발 전용 미리보기(/dev/waiting)가 같이 쓴다.
 */
export function WaitingPanel({
  elementCount,
  completedJobs,
  totalJobs,
  lineMs,
}: {
  elementCount: Partial<Record<ElementKey, number>> | null | undefined;
  completedJobs: number;
  totalJobs: number;
  /** 미리보기에서만 문구 간격을 바꾼다(기본 WAITING_LINE_MS) */
  lineMs?: number;
}) {
  return (
    <div className="flex flex-col items-center px-4 pt-5 pb-2 text-center" data-writing-video>
      <div className="relative w-full max-w-[320px]">
        <div className="flex justify-center">
          <HyeanVideo name="writing" mode="loop" background="#1A1228" feather alt="리포트를 쓰는 혜안아씨" className="h-auto w-[210px]" style={{ aspectRatio: "3 / 4" }} />
        </div>
        <WaitingBubble lines={waitingLines(elementCount)} intervalMs={lineMs} />
      </div>
      <p className="mt-2 text-[13px] text-white/80" aria-live="polite">
        {totalJobs}단계 중 {completedJobs}단계 끝
      </p>
    </div>
  );
}
