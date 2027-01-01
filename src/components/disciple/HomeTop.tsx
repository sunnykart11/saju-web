"use client";

import { createContext, useContext, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import type { MeInfo } from "@/app/api/member/me/route";
import { giftQuestions, SIGNUP_GIFT } from "@/config/pouch";
import { trackHomeStep, trackHomeView } from "@/lib/analytics-events";
import { loadLastReport } from "@/lib/last-report";
import { useMe } from "./use-me";

const HomeMemberContext = createContext<{ me: MeInfo | null; failed: boolean }>({ me: null, failed: false });
export const useHomeMember = () => useContext(HomeMemberContext);

/** 새 첫 화면이 쓰는 회원 정보를 한 번만 읽어 맨 위(복주머니)와 혜안아씨 카드(사주 목록)가 같이 쓴다. 다른 화면에서 돌아오면 다시 읽는다 */
export function HomeMember({ children }: { children: ReactNode }) {
  const { me, failed, load } = useMe();
  useEffect(() => queueMicrotask(() => void load()), [load]);
  useEffect(() => void trackHomeView(), []);
  return <HomeMemberContext value={{ me, failed }}>{children}</HomeMemberContext>;
}

/** 제자 카드의 링크. 눌렀다는 것만 센다 */
export const DiscipleLink = (props: ComponentProps<typeof Link>) => <Link {...props} onClick={() => trackHomeStep("home_disciple")} />;

/**
 * 새 첫 화면의 맨 위: 가입 선물 띠 + 이름 · 복주머니 · 로그인.
 * 처음에는 가입 전 모습으로 그리고, 회원이면 같은 높이 안에서 글만 바꾼다(아래 화면이 밀리지 않게).
 */
export function HomeTop() {
  const { me } = useHomeMember();
  const balance = me?.member?.balance;
  const empty = balance === 0;
  const pill = "rounded-full border border-[#C9A35B]/60 px-3 py-1 text-[12.5px] text-[#E9D08A]";

  return (
    <>
      <Link
        href={empty ? "/pouch" : "/me"}
        className="flex h-[34px] items-center justify-center gap-1.5 bg-[#C9A35B] text-[13.5px] font-semibold tracking-tight text-[#2B1E3F]"
        data-testid="home-gift"
      >
        {empty ? "복주머니 채우러 가기" : balance ? `복주머니가 ${balance}개 있어` : `가입하면 ${giftQuestions()} · 복주머니 ${SIGNUP_GIFT}개 증정`}
        <span aria-hidden>›</span>
      </Link>
      <header className="flex h-[46px] items-center justify-between px-4">
        <span className="text-[17px] font-semibold tracking-tight text-[#E9D08A]">혜안아씨</span>
        <span className="flex items-center gap-2.5 text-[12.5px]">
          <Link href="/me" className={pill} data-testid="home-pouch">
            복주머니 {balance ?? 0}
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

/** 이 브라우저에서 만들던 리포트가 있으면 돌아가는 길(지금 화면의 첫 화면과 같다) */
export function LastReportLink() {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => queueMicrotask(() => setHref(loadLastReport())), []);
  return href ? (
    <a href={href} className="mt-3 block text-center text-[12.5px] text-[#E9D08A] underline underline-offset-2" data-testid="last-report">
      만들던 내 리포트 보기
    </a>
  ) : null;
}
