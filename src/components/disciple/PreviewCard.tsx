"use client";

import Link from "next/link";

type Props = {
  /** 가진 복주머니 수 */
  balance: number;
  accent: string;
  /** 복주머니를 채우러 가는 주소 */
  charge: string;
  onMore: () => void;
  onOther: () => void;
};

/** 아직 나오지 않은 말풍선의 자리. 글은 들어 있지 않다 */
export function PartGap() {
  return (
    <div className="ml-[42px] space-y-1.5" style={{ maskImage: "linear-gradient(rgba(0,0,0,.55), transparent)", WebkitMaskImage: "linear-gradient(rgba(0,0,0,.55), transparent)" }} aria-hidden>
      {[["w-[190px]", "w-[120px]"], ["w-[160px]"]].map((bars, i) => (
        <div key={i} className="w-fit space-y-2 rounded-2xl bg-[#F7EFDC] px-3.5 py-3.5">
          {bars.map((w) => (
            <div key={w} className={`h-2 rounded-full bg-[#2B1E3F]/35 ${w}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** 가입하기 전에 앞부분만 들은 회원: 복주머니로 마저 듣게 한다. 없으면 채우러 가는 버튼이 뜬다(가입하지 않은 손님은 GuestPay) */
export function PreviewCard({ balance, accent, charge, onMore, onOther }: Props) {
  const button = { className: "pressable block w-full rounded-xl py-3.5 text-[15.5px] font-semibold text-[#2B1E3F]", style: { background: accent }, "data-testid": "ask-more" };
  return (
    <section className="space-y-3" data-testid="ask-part">
      <PartGap />
      <div className="rounded-2xl border border-[rgba(247,239,220,.14)] bg-[#382a50] p-4 text-center">
        {balance === 0 ? (
          <>
            <p className="mb-3 text-[14.5px] leading-relaxed break-keep">복주머니가 없어. 채우고 오면 나머지를 바로 들려줄게.</p>
            <Link href={charge} {...button}>
              복주머니 채우기
            </Link>
          </>
        ) : (
          <button type="button" onClick={onMore} {...button}>
            마저 듣기
          </button>
        )}
        {balance ? <p className="mt-2.5 text-[12.5px] break-keep text-white/65">복주머니 1개를 써. 지금 {balance}개 있어.</p> : null}
      </div>
      <button type="button" onClick={onOther} className="mx-auto block px-3 py-1 text-white/60 underline underline-offset-4">
        <span className="text-[13px]">다른 걸 물어볼래</span>
      </button>
    </section>
  );
}
