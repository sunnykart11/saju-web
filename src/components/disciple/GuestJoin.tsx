"use client";

import { DEAL_PACK, POUCH_DEAL } from "@/config/pouch";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 가입하지 않은 손님이 답을 다 본 직후(2027-01-02 사용자 결정): 가입하면 이 답이 남고, 24시간 동안 복주머니를 싸게 산다는 것을 알린다 */
export function GuestJoin({ accent, onJoin }: { accent: string; onJoin: () => void }) {
  return (
    <section className="rounded-2xl border border-[#C9A35B]/55 bg-[#382a50] p-4" data-testid="ask-join">
      <p className="text-[15px] leading-relaxed font-semibold break-keep">가입하면 이 답을 보관해 줄게</p>
      <p className="mt-1 text-[13.5px] leading-relaxed break-keep text-white/75">
        지금은 창을 닫으면 다시 볼 수 없어. 새로 가입하면 {POUCH_DEAL.hours}시간 동안 복주머니 {DEAL_PACK.count}개를{" "}
        <b className="font-semibold text-[#E9D08A]">{won(POUCH_DEAL.price)}에</b> 살 수 있어(원래 {won(DEAL_PACK.price)}).
      </p>
      <button type="button" onClick={onJoin} className="pressable mt-3 block w-full rounded-xl py-3 text-[15px] font-semibold text-[#2B1E3F]" style={{ background: accent }} data-testid="ask-join-button">
        가입하고 이 답 보관하기
      </button>
    </section>
  );
}
