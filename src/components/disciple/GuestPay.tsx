"use client";

import { useEffect } from "react";
import { DEAL_PACK, DEAL_TEXT, QUESTION_WON } from "@/config/pouch";
import { trackAskStep } from "@/lib/analytics-events";
import { PartGap } from "./PreviewCard";
import { Sheet } from "./Sheet";

const DEAL_WAS = `${DEAL_PACK.price.toLocaleString("ko-KR")}원`;
/** 결제 안내의 가입 버튼. 누르면 뜨는 가입 창의 제목도 같다. 이 제목과 아래 두 줄은 사용자가 정한 문구다(2027-01-02) */
export const JOIN_PERKS = "회원가입하고 혜택 받기";
export const JOIN_PERKS_SUB = (
  <>
    1. 지금까지 나눈 이야기를 그대로 보관해 줄게. 언제든 재접속해서 대화를 이어나갈 수 있어.
    <br />
    2. 회원가입 후 {DEAL_TEXT}(원래 {DEAL_WAS})
  </>
);

type Props = {
  /** 앞부분을 먼저 들려줬는가. 못 들려줬으면 결제한 뒤에 답을 쓴다 */
  heard: boolean;
  /** 이미 결제했는데 답을 아직 못 들었다 */
  paid: boolean;
  accent: string;
  /** 결제창을 여는 중 */
  busy: boolean;
  onPay: () => void;
  /** 가입 창을 연다. 가입하거나 로그인하면 나눈 대화가 회원의 대화로 남는다 */
  onLogin: () => void;
};

/** 결제 안내. 문구와 차례, 빨간 글씨는 사용자가 정했다(2027-01-02). 대화 아래의 카드와 팝업이 같은 것을 보인다. 앞부분을 못 들려준 날과 이미 결제한 때에만 버튼의 말이 다르다 */
function PayBox({ heard, paid, accent, busy, onPay, onLogin }: Props) {
  return (
    <div className="text-center">
      {heard || paid ? null : <p className="mb-3 text-[14.5px] leading-relaxed break-keep">이 질문은 결제하면 바로 답해 줄게.</p>}
      <button type="button" onClick={onPay} disabled={busy} className="pressable block w-full rounded-xl py-3.5 text-[15.5px] font-semibold text-[#2B1E3F] disabled:opacity-50" style={{ background: accent }} data-testid="ask-pay-button">
        {paid ? "결제한 답 이어서 보기" : busy ? "결제창 여는 중" : heard ? `${QUESTION_WON} 결제하고 이어서 보기` : `${QUESTION_WON} 결제하고 답 보기`}
      </button>
      <button type="button" onClick={onLogin} className="mt-3.5 underline underline-offset-4" data-testid="ask-pay-login">
        <span className="text-[14px] text-white/90">{JOIN_PERKS}</span>
      </button>
      <p className="mt-1.5 text-[12.5px] leading-relaxed font-semibold break-keep text-[#FF6B60]">
        {DEAL_TEXT} <span className="whitespace-nowrap">(원래 {DEAL_WAS})</span>
      </p>
    </div>
  );
}

/** 가입하지 않은 손님의 둘째 질문부터: 질문 하나의 값을 바로 내고 답을 이어서 본다(복주머니를 사는 것이 아니다). 대화 아래에 남는 카드 */
export function GuestPay(box: Props) {
  const { heard } = box;
  useEffect(() => {
    if (heard) trackAskStep("ask_preview");
  }, [heard]);
  return (
    <section className="space-y-3" data-testid="ask-pay">
      {heard ? <PartGap /> : null}
      <div className="rounded-2xl border border-[rgba(247,239,220,.14)] bg-[#382a50] p-4">
        <PayBox {...box} />
      </div>
    </section>
  );
}

/** 앞부분이 다 나오고 뜨는 팝업(2027-01-02 사용자 결정). 닫으면 같은 카드가 대화 아래에 남아 있다 */
export function GuestPayPop({ onClose, ...box }: Props & { onClose: () => void }) {
  return (
    <Sheet label="결제하고 이어서 보기" testId="ask-pay-pop" onClose={onClose}>
      <PayBox {...box} />
    </Sheet>
  );
}
