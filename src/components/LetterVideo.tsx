"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { HyeanVideo } from "./HyeanVideo";

/**
 * 리포트 맨 아래, 편지 카드 바로 위. 화면에 들어오면 1회 재생하고, 끝나면 바로 아래 편지 카드(data-rd-fold)가 펼쳐진다.
 * 메일 첨부 HTML에는 들어가지 않는다(ReportView만 letterTop으로 넘긴다).
 */
export function LetterVideo() {
  const box = useRef<HTMLDivElement>(null);
  const [replayKey, setReplayKey] = useState(0);
  const [played, setPlayed] = useState(false);

  function fold(): HTMLElement | null {
    return (box.current?.nextElementSibling as HTMLElement | null) ?? null;
  }

  // 처음에는 카드를 접어 두고(영상 뒤에 펼쳐진다), 깜빡임이 없게 그리기 전에 접는다
  useLayoutEffect(() => {
    fold()?.setAttribute("data-folded", "true");
  }, []);

  function handleEnded() {
    fold()?.removeAttribute("data-folded");
    setPlayed(true);
  }

  function replay() {
    fold()?.setAttribute("data-folded", "true");
    setPlayed(false);
    setReplayKey((k) => k + 1);
  }

  return (
    <div ref={box} className="my-3 flex flex-col items-center">
      <HyeanVideo
        name="letter"
        mode="viewport"
        background="#ffffff"
        alt="편지를 건네는 혜안아씨"
        className="h-auto w-[240px] overflow-hidden rounded-2xl"
        style={{ aspectRatio: "3 / 4" }}
        onEnded={handleEnded}
        replayKey={replayKey}
      />
      <button
        type="button"
        onClick={replay}
        disabled={!played}
        className="mt-2 rounded-full border border-white/25 px-3 py-1 text-[12px] text-white/75 disabled:opacity-40"
      >
        다시 보기
      </button>
    </div>
  );
}
