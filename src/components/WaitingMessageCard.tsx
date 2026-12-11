"use client";

import { WordReveal } from "./WordReveal";

/** 결제 후 대기 화면의 혜안아씨 문구 카드(한 어절씩). ReportView와 개발 전용 미리보기(/dev/waiting)가 같이 쓴다 */
export function WaitingMessageCard({ sentences, msPerWord }: { sentences: string[]; msPerWord?: number }) {
  return (
    <section className="mx-4 mt-3 rounded-2xl bg-white/5 px-4 py-4 text-[14px] leading-[1.85]" data-waiting-message>
      <p className="mb-2 text-xs tracking-wide text-[#C9A35B]">아씨가 지금 보고 있는 것</p>
      <WordReveal text={sentences.join(" ")} msPerWord={msPerWord} className="text-white/90" />
    </section>
  );
}
