"use client";

import { useEffect } from "react";
import { QUESTION_WON } from "@/config/pouch";
import { trackAskStep } from "@/lib/analytics-events";
import { PartGap } from "./PreviewCard";

type Props = {
  /** 앞부분을 먼저 들려줬는가. 못 들려줬으면 결제한 뒤에 답을 쓴다 */
  heard: boolean;
  /** 이미 결제했는데 답을 아직 못 들었다 */
  paid: boolean;
  accent: string;
  /** 결제창을 여는 중 */
  busy: boolean;
  onPay: () => void;
  /** 이미 가입한 손님(복주머니로 듣는다) */
  onLogin: () => void;
  onOther: () => void;
};

/** 가입하지 않은 손님의 둘째 질문부터: 질문 하나의 값을 바로 내고 답을 이어서 본다(2027-01-02 사용자 결정. 복주머니를 사는 것이 아니다) */
export function GuestPay({ heard, paid, accent, busy, onPay, onLogin, onOther }: Props) {
  useEffect(() => {
    if (heard) trackAskStep("ask_preview");
  }, [heard]);
  return (
    <section className="space-y-3" data-testid="ask-pay">
      {heard ? <PartGap /> : null}
      <div className="rounded-2xl border border-[rgba(247,239,220,.14)] bg-[#382a50] p-4 text-center">
        <p className="text-[14.5px] leading-relaxed break-keep">{heard ? "뭘 하지 말고 뭘 할지, 언제 움직이고 언제 조심할지가 아직 남았어." : "이 질문은 결제하면 바로 답해 줄게."}</p>
        <button type="button" onClick={onPay} disabled={busy} className="pressable mt-3 block w-full rounded-xl py-3.5 text-[15.5px] font-semibold text-[#2B1E3F] disabled:opacity-50" style={{ background: accent }} data-testid="ask-pay-button">
          {paid ? "결제한 답 이어서 보기" : busy ? "결제창 여는 중" : heard ? `${QUESTION_WON} 결제하고 이어서 보기` : `${QUESTION_WON} 결제하고 답 보기`}
        </button>
        <p className="mt-2.5 text-left text-[12px] leading-relaxed break-keep text-white/60">
          이 질문 하나의 값이야. 답을 다 보여 준 뒤에는 환불되지 않고, 답을 만들지 못하면 바로 결제를 취소해 줄게. 창을 닫으면 이 대화는 다시 볼 수 없어.
        </p>
        <button type="button" onClick={onLogin} className="mt-2.5 text-white/70 underline underline-offset-4">
          <span className="text-[13px]">이미 가입했으면 로그인해서 보기</span>
        </button>
      </div>
      <button type="button" onClick={onOther} className="mx-auto block px-3 py-1 text-white/60 underline underline-offset-4">
        <span className="text-[13px]">다른 걸 물어볼래</span>
      </button>
    </section>
  );
}
