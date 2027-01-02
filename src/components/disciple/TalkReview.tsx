"use client";

import { useState } from "react";
import type { DiscipleId } from "@/config/disciples";
import { LINE_MAX } from "@/lib/review-strip";
import { postJson } from "./post";

const FAIL: Record<string, string> = {
  done: "후기는 전에 남겼어. 고마워.",
  login: "로그인이 풀렸어. 다시 들어와서 남겨 줘.",
};

/**
 * 제자와의 첫 상담을 다 들은 뒤 답 아래에 한 번 뜨는 후기 칸(2027-01-01 사용자 요청). 별을 누르면 한 줄 쓰는 칸이 열린다.
 * 본인이 보여 줘도 된다고 고르면 바로 첫 화면에 이름 없이 보인다(운영자가 숨긴 것은 내려간다).
 * onWriting: 쓰는 중인지 알린다(그동안 할인 창을 띄우지 않는다)
 */
export function TalkReview({ who, accent, onWriting, onClose }: { who: DiscipleId; accent: string; onWriting: (on: boolean) => void; onClose: () => void }) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"write" | "busy" | "done">("write");
  const [msg, setMsg] = useState<string | null>(null);
  const len = [...text.trim()].length;
  const ready = rating > 0 && len >= 2 && len <= LINE_MAX && state === "write";

  async function submit() {
    setState("busy");
    setMsg(null);
    const r = await postJson("/api/member/review", { who, rating, text: text.trim(), consent });
    if (r.ok || r.reason === "done") {
      setState("done");
      onWriting(false);
    } else setState("write");
    setMsg(r.ok ? "고마워! 잘 읽을게." : (FAIL[r.reason ?? ""] ?? "저장하지 못했어. 조금 뒤에 다시 눌러 줘."));
  }

  return (
    <section className="rounded-2xl border border-[#C9A35B]/40 bg-[#382a50] px-4 py-3" data-testid="ask-review">
      {state === "done" ? null : (
        <>
          <div className="flex items-center justify-between">
            <p className="text-[14px] font-semibold">방금 상담 어땠어?</p>
            <button
              type="button"
              onClick={() => {
                onWriting(false);
                onClose();
              }}
              className="-mr-2 px-2 py-1 text-white/60"
            >
              {/* 버튼에 바로 준 글자 크기는 globals.css의 font: inherit에 눌려 먹지 않는다 */}
              <span className="text-[12.5px]">다음에</span>
            </button>
          </div>
          <div className="mt-0.5 flex gap-1" role="radiogroup" aria-label="별점">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n}점`}
                onClick={() => {
                  setRating(n);
                  onWriting(true);
                }}
                className="px-0.5"
                style={{ color: n <= rating ? accent : "rgba(255,255,255,.22)" }}
              >
                <span className="block text-[32px] leading-none">★</span>
              </button>
            ))}
          </div>
          {rating ? (
            <>
              <label className="mt-2.5 block">
                <span className="text-[12px] text-white/60">
                  한 줄 후기 ({len}/{LINE_MAX}자)
                </span>
                {/* 글자가 16px보다 작으면 아이폰이 화면을 확대한다(입력칸은 바깥 글자 크기를 물려받는다) */}
                <input
                  value={text}
                  maxLength={LINE_MAX}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="느낀 대로 적어 줘"
                  className="mt-1 block w-full rounded-lg border border-white/20 bg-white/5 px-3 py-2 text-white outline-none placeholder:text-white/40 focus:border-[#C9A35B]"
                />
              </label>
              <label className="mt-2.5 flex items-start gap-2 text-[12.5px] leading-snug break-keep text-white/80">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
                첫 화면에 보여 줘도 돼 (이름은 안 보여)
              </label>
              <button type="button" onClick={() => void submit()} disabled={!ready} className="pressable mt-3 w-full rounded-xl py-3 text-[14.5px] font-semibold text-[#2B1E3F] disabled:opacity-40" style={{ background: accent }} data-testid="ask-review-send">
                {state === "busy" ? "남기는 중" : "후기 남기기"}
              </button>
            </>
          ) : null}
        </>
      )}
      {msg ? (
        <p className={`text-center text-[13px] text-[#E9D08A] ${state === "done" ? "" : "mt-2"}`} role="status">
          {msg}
        </p>
      ) : null}
    </section>
  );
}
