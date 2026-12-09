"use client";

import { useEffect, useState } from "react";
import { WAITING_LINE_MS } from "@/config/waiting-lines";

const FADE_MS = 450;

/**
 * 대기 화면 말풍선: 문구를 WAITING_LINE_MS(미리보기는 intervalMs)마다 바꾸고, 바뀔 때 부드럽게 사라졌다 나타난다.
 * 리포트가 완성되면 부모가 이 컴포넌트를 내려 타이머가 멈춘다.
 */
export function WaitingBubble({ lines, intervalMs = WAITING_LINE_MS }: { lines: string[]; intervalMs?: number }) {
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(true);
  const count = lines.length;

  useEffect(() => {
    if (count < 2) return;
    let fade: ReturnType<typeof setTimeout> | undefined;
    const tick = setInterval(() => {
      setShown(false);
      fade = setTimeout(() => {
        setI((n) => (n + 1) % count);
        setShown(true);
      }, FADE_MS);
    }, intervalMs);
    return () => {
      clearInterval(tick);
      if (fade) clearTimeout(fade);
    };
  }, [count, intervalMs]);

  if (!count) return null;
  // 명식 값이 늦게 와서 목록 길이가 바뀌어도 범위 안의 문구를 보여 준다
  const line = lines[i % count];
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-2" data-waiting-bubble>
      <div
        className="relative max-w-[270px] rounded-2xl px-4 py-2.5 text-center text-[13.5px] leading-snug font-medium text-[#2B1E3F] shadow-lg"
        style={{ background: "rgba(247,239,220,0.96)", opacity: shown ? 1 : 0, transform: shown ? "translateY(0)" : "translateY(4px)", transition: `opacity ${FADE_MS}ms ease, transform ${FADE_MS}ms ease` }}
        aria-live="polite"
      >
        {/* 말꼬리(위쪽, 혜안아씨 쪽) */}
        <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45" style={{ background: "rgba(247,239,220,0.96)" }} aria-hidden />
        <span className="relative">{line}</span>
      </div>
    </div>
  );
}
