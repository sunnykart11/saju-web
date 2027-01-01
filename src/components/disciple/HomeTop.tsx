"use client";

import { createContext, useContext, useEffect, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import type { MeInfo } from "@/app/api/member/me/route";
import type { DiscipleId } from "@/config/disciples";
import { giftQuestions, SIGNUP_GIFT } from "@/config/pouch";
import { trackHomeStep, trackHomeView } from "@/lib/analytics-events";
import { countHomeClick } from "@/lib/online-client";
import { useLastReport } from "../use-last-report";
import { DealOffer, DealStrip, useOnSale } from "./DealOffer";
import { useMe } from "./use-me";

const HomeMemberContext = createContext<{ me: MeInfo | null; failed: boolean }>({ me: null, failed: false });
export const useHomeMember = () => useContext(HomeMemberContext);

/** 새 첫 화면이 쓰는 회원 정보를 한 번만 읽어 맨 위(복주머니)와 혜안아씨 카드(사주 목록), 할인 창이 같이 쓴다. 다른 화면에서 돌아오면 다시 읽는다 */
export function HomeMember({ children }: { children: ReactNode }) {
  const { me, failed, load } = useMe();
  useEffect(() => queueMicrotask(() => void load()), [load]);
  useEffect(() => void trackHomeView(), []);
  return (
    <HomeMemberContext value={{ me, failed }}>
      {children}
      <DealOffer me={me} />
    </HomeMemberContext>
  );
}

/** 제자 카드의 링크. 누가 많이 눌렸는지 센다('인기' 딱지). 누른 사람이 누구인지는 세지 않는다 */
export function DiscipleLink({ who, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { who: DiscipleId }) {
  const click = () => {
    trackHomeStep("home_disciple");
    countHomeClick(who);
  };
  return <Link {...props} href={`/ask/${who}`} onClick={click} />;
}

/** 혜안아씨 카드의 말풍선. 무료 첫 질문은 가입하지 않은 손님에게만 있다(2027-01-01 사용자 결정) */
export function MasterSays() {
  const { me } = useHomeMember();
  return me?.member ? "누구 사주를 볼까?" : "첫 질문은 무료야";
}

/**
 * 새 첫 화면의 맨 위: 가입 선물 띠 + 이름 · 내 정보 · 로그인. 남은 복주머니는 띠에만 적는다(2027-01-01 사용자 결정).
 * 처음에는 가입 전 모습으로 그리고, 회원이면 같은 높이 안에서 글만 바꾼다(아래 화면이 밀리지 않게).
 * 24시간 할인 시간이 남은 회원에게는 빨간 띠(한정특가 + 남은 시간)로 바꿔 보여 주고, 시간이 끝나면 원래 띠로 돌아간다.
 */
export function HomeTop() {
  const { me } = useHomeMember();
  const balance = me?.member?.balance;
  const empty = balance === 0;
  const dealEnds = me?.member?.deal?.endsAt;
  const onSale = useOnSale(dealEnds);
  const pill = "rounded-full border border-[#C9A35B]/60 px-3 py-1 text-[12.5px] text-[#E9D08A]";

  return (
    <>
      {onSale && dealEnds ? (
        <DealStrip endsAt={dealEnds} balance={balance} />
      ) : (
        <Link
          href={empty ? "/pouch" : "/me"}
          className="flex h-[34px] items-center justify-center gap-1.5 bg-[#C9A35B] text-[13.5px] font-semibold tracking-tight text-[#2B1E3F]"
          data-testid="home-gift"
        >
          {empty ? "복주머니 채우러 가기" : balance ? `복주머니가 ${balance}개 있어` : `가입하면 ${giftQuestions()} · 복주머니 ${SIGNUP_GIFT}개 증정`}
          <span aria-hidden>›</span>
        </Link>
      )}
      <header className="flex h-[46px] items-center justify-between px-4">
        <span className="text-[17px] font-semibold tracking-tight text-[#E9D08A]">혜안아씨</span>
        <span className="flex items-center gap-2.5 text-[12.5px]">
          <Link href="/me" className={pill} data-testid="home-me">
            내 정보
          </Link>
          {me?.member ? null : (
            <Link href="/me" className="py-1 text-white/80" data-testid="home-login">
              로그인
            </Link>
          )}
        </span>
      </header>
    </>
  );
}

/** 이 브라우저에서 만들던, 결제한 리포트가 있으면 돌아가는 길. 리포트를 기다리다 가입하러 온 손님이 바로 찾게 맨 위에 둔다(2027-01-01) */
export function LastReportLink() {
  const href = useLastReport();
  return href ? (
    <a href={href} className="pressable mb-3.5 flex h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#C9A35B]/55 bg-[#382a50] text-[13.5px] font-semibold text-[#E9D08A]" data-testid="last-report">
      만들던 내 리포트 보기
      <span aria-hidden>›</span>
    </a>
  ) : null;
}
