"use client";

import Link from "next/link";
import { useEffect } from "react";
import { QUESTION_WON } from "@/config/pouch";
import { trackAskStep } from "@/lib/analytics-events";

type Props = {
  /** 가진 복주머니 수. 가입하지 않았으면 undefined */
  balance?: number;
  /** 지금 가입하면 복주머니를 줄 수 있는가 */
  gift: boolean;
  accent: string;
  /** 복주머니를 채우러 가는 주소 */
  charge: string;
  onMore: () => void;
  onOther: () => void;
};

/** 가입 전 미리 듣기가 끝난 자리: 무엇이 남았는지 알리고, 가입해서(회원이면 바로) 마저 듣게 한다 */
export function PreviewCard({ balance, gift, accent, charge, onMore, onOther }: Props) {
  const member = balance !== undefined;
  const button = { className: "pressable mt-3 block w-full rounded-xl py-3.5 text-[15.5px] font-semibold text-[#2B1E3F]", style: { background: accent }, "data-testid": "ask-more" };
  const price = balance ? `복주머니 1개를 써. 지금 ${balance}개 있어.` : !member && gift ? "가입하면 주는 복주머니 1개로 들으니까 결제는 없어." : `복주머니 1개 · ${QUESTION_WON}`;
  useEffect(() => {
    if (!member) trackAskStep("ask_preview");
  }, [member]);
  return (
    <section className="space-y-3" data-testid="ask-part">
      {/* 아직 나오지 않은 말풍선의 자리. 글은 들어 있지 않다 */}
      <div className="ml-[42px] space-y-1.5" style={{ maskImage: "linear-gradient(rgba(0,0,0,.55), transparent)", WebkitMaskImage: "linear-gradient(rgba(0,0,0,.55), transparent)" }} aria-hidden>
        {[["w-[190px]", "w-[120px]"], ["w-[160px]"]].map((bars, i) => (
          <div key={i} className="w-fit space-y-2 rounded-2xl bg-[#F7EFDC] px-3.5 py-3.5">
            {bars.map((w) => (
              <div key={w} className={`h-2 rounded-full bg-[#2B1E3F]/35 ${w}`} />
            ))}
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-[rgba(247,239,220,.14)] bg-[#382a50] p-4 text-center">
        <p className="text-[14.5px] leading-relaxed break-keep">뭘 하지 말고 뭘 할지, 언제 움직이고 언제 조심할지가 아직 남았어.</p>
        {balance === 0 ? (
          <Link href={charge} {...button}>
            복주머니 채우고 마저 듣기
          </Link>
        ) : (
          <button type="button" onClick={onMore} {...button}>
            {member ? "마저 듣기" : "가입하고 마저 듣기"}
          </button>
        )}
        <p className="mt-2.5 text-[12.5px] break-keep text-white/65">{price}</p>
      </div>
      <button type="button" onClick={onOther} className="mx-auto block px-3 py-1 text-white/60 underline underline-offset-4">
        <span className="text-[13px]">다른 걸 물어볼래</span>
      </button>
    </section>
  );
}
