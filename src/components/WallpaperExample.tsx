"use client";

import { useEffect, useState } from "react";
import { drawWallpaperMonth, type WallpaperDay } from "@/lib/calendar/draw";

const FONT = "'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif";

/**
 * 결제 전 화면의 배경화면 달력 예시. 고객 본인의 날이 아니라 고정 예시(다른 사람 화면)다 —
 * 신년·달 평가는 결제 전에 미리 말하지 않는다. 그림은 결제 후 받는 것과 같은 그리기 함수로 그린다.
 */
const EXAMPLE: { day: number; kind: WallpaperDay["kind"]; label: string; line: string }[] = [
  { day: 6, kind: "money", label: "재물운 좋은 날", line: "지출 점검·계약 검토에 좋은 날" },
  { day: 13, kind: "love", label: "연애운 좋은 날", line: "먼저 연락하기 좋은 날" },
  { day: 19, kind: "work", label: "일 운 좋은 날", line: "제안·면접·발표에 좋은 날" },
  { day: 24, kind: "caution", label: "조심할 날", line: "큰 결정은 미루는 날" },
  { day: 28, kind: "study", label: "공부가 잘되는 날", line: "책·강의에 집중이 잘되는 날" },
];

export function WallpaperExample({ year, accent }: { year: number; accent: string }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    (async () => {
      await document.fonts?.ready;
      const canvas = document.createElement("canvas");
      const days = EXAMPLE.map((d) => ({ ...d, weekday: new Date(year, 0, d.day).getDay() }));
      drawWallpaperMonth(canvas, { year, month: 1, days }, FONT);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
      if (!alive || !blob) return;
      made = URL.createObjectURL(blob);
      setUrl(made);
    })();
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [year]);

  return (
    <section className="mt-10 px-5" data-testid="wallpaper-example">
      <h2 className="font-serif text-[16px] font-semibold">{year}년 배경화면 달력</h2>
      <p className="mt-1 text-[12px] leading-relaxed text-white/55">
        {year}년 열두 달을 이런 잠금화면 이미지 12장으로 줘. 달마다 연애·재물·일·공부가 잘 풀리는 날 네 개와 조심할 날 하나를 표시해. 리포트 화면에서 바로 저장하고, 메일로도 받아. 아래는 다른 사람 예시 화면이야.
      </p>
      <div className="mt-4 flex justify-center">
        <div className="relative w-[210px] rounded-[34px] p-[7px]" style={{ background: "#0b0812", boxShadow: `0 0 0 1px ${accent}55, 0 18px 40px rgba(0,0,0,0.45)` }}>
          <div className="relative overflow-hidden rounded-[28px]" style={{ aspectRatio: "1170 / 2532", background: "#1a1228" }}>
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element -- 화면에서 그린 예시 그림(blob)
              <img src={url} alt={`${year}년 1월 배경화면 달력 예시`} className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <div className="absolute inset-0 animate-pulse bg-white/5" />
            )}
            {/* 잠금화면 시계 자리(실제 폰에서는 시계가 이 위치에 뜬다) */}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center pt-[7px]" aria-hidden>
              <span className="h-[18px] w-[62px] rounded-full bg-black" />
            </div>
            <div className="pointer-events-none absolute inset-x-0 top-[9%] text-center text-white" aria-hidden>
              <p className="text-[10px] font-medium opacity-85">1월 {EXAMPLE[0].day}일 {["일", "월", "화", "수", "목", "금", "토"][new Date(year, 0, EXAMPLE[0].day).getDay()]}요일</p>
              <p className="text-[46px] leading-none font-semibold tracking-tight">9:41</p>
            </div>
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-white/45">예시 화면 · 실제 날짜와 문장은 네 사주로 정해져</p>
    </section>
  );
}
