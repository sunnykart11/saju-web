"use client";

import { useEffect, useRef, useState } from "react";
import { DISCIPLES, type DiscipleId } from "@/config/disciples";
import { WordReveal } from "@/components/WordReveal";
import { DiscipleFace } from "./DiscipleFace";

/** 말이 나오는 속도(어절당 ms). 답이 들어오는 속도(실측 38)보다 조금 빨라서, 들어온 글이 밀려 있지 않는다 */
const MS_PER_WORD = 30;
const BUBBLE = "w-fit max-w-full rounded-2xl px-3.5 py-2.5 text-[14.5px] leading-relaxed break-keep [overflow-wrap:anywhere] text-[#2B1E3F]";
const CREAM = { background: "rgba(247,239,220,0.96)" };

type Props = {
  who: DiscipleId;
  /** 한 줄이 말풍선 하나 */
  lines: string[];
  /** 글이 아직 들어오는 중 */
  streaming?: boolean;
  /** 지난 대화: 움직임 없이 바로 */
  plain?: boolean;
  /** 앞에서 이미 들은 말풍선 수(가입하지 않고 먼저 들은 앞부분). 움직임 없이 바로 보이고 그다음부터 나온다 */
  heard?: number;
  /** 말풍선이 하나씩 늘 때마다(화면을 아래로 내린다) */
  onGrow?: () => void;
  /** 마지막 말까지 다 나왔을 때 */
  onDone?: () => void;
};

/** 제자의 말. 한 줄을 말풍선 하나로 그리고, 앞 말이 다 나온 뒤에 다음 말이 나온다 */
export function AskBubbles({ who, lines, streaming = false, plain = false, heard = 0, onGrow, onDone }: Props) {
  /** 끝까지 나온 말풍선 수 */
  const [done, setDone] = useState(heard);
  const calls = useRef({ onGrow, onDone });
  useEffect(() => {
    calls.current = { onGrow, onDone };
  });
  const shown = plain ? lines.length : Math.min(done + 1, lines.length);
  useEffect(() => {
    if (!plain) calls.current.onGrow?.();
  }, [shown, plain]);
  const finished = !plain && !streaming && lines.length > 0 && done >= lines.length;
  useEffect(() => {
    if (finished) calls.current.onDone?.();
  }, [finished]);

  return (
    <div className="flex items-start gap-2">
      <DiscipleFace id={who} size={34} />
      <div className="min-w-0 max-w-[84%] space-y-1.5">
        <p className="text-[12px] leading-none text-white/60">{DISCIPLES[who].name}</p>
        {lines.slice(0, shown).map((line, i) => (
          <div key={i} className={`${BUBBLE} ${i === 0 ? "rounded-tl-sm" : ""}`} style={CREAM}>
            {plain || i < heard ? <p>{line}</p> : <WordReveal text={line} msPerWord={MS_PER_WORD} hold={streaming && i === lines.length - 1} reserve={false} onDone={() => setDone((n) => Math.max(n, i + 1))} />}
          </div>
        ))}
        {streaming && done >= lines.length ? (
          <div className={`${BUBBLE} ${lines.length ? "" : "rounded-tl-sm"}`} style={CREAM}>
            <span className="inline-flex gap-1 py-1" role="status" aria-label="사주를 보는 중">
              {[0, 1, 2].map((d) => (
                <span key={d} className="h-1.5 w-1.5 rounded-full bg-[#2B1E3F]/50" style={{ animation: `dot-pulse 1.2s ${d * 0.2}s infinite` }} />
              ))}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
