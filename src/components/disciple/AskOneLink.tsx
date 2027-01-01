"use client";

import { useEffect } from "react";
import Link from "next/link";
import { giftQuestions, QUESTION_WON } from "@/config/pouch";
import { trackPrepayAsk } from "@/lib/analytics-events";
import { carry } from "@/lib/disciple/keep";
import type { MemberBirth } from "@/lib/member/members";
import { useMe } from "./use-me";

/**
 * 버튼의 두 줄. gift: 지금 가입하면 선물을 받는가.
 * '첫 질문 무료'는 정말 받을 때만 적는다. 이미 회원이거나 이 폰에서 받았거나 오늘 선물이 다 나갔으면 값만 보인다
 */
export const askOneLines = (question: string, gift: boolean): [string, string] => [
  `${question ? "이 질문" : "궁금한 것"} 하나만 먼저 물어볼래?`,
  `제자에게 질문 1개 ${QUESTION_WON}${gift ? ` · 가입하면 ${giftQuestions()}` : ""}`,
];

/**
 * 결제 직전 화면의 결제 버튼 바로 밑(2026-12-31 사용자 결정): 전체 풀이를 사지 않더라도 이 질문 하나는 제자에게 물을 수 있게 한다.
 * 보던 사람의 생일과 질문은 이 탭의 저장소로 넘긴다(주소에 싣지 않는다).
 */
export function AskOneLink({ birth, question }: { birth: MemberBirth; question: string }) {
  const { me, load } = useMe(false, false);
  useEffect(() => queueMicrotask(() => void load()), [load]);
  const [ask, price] = askOneLines(question, me?.giftReady === true);
  return (
    <Link
      href="/ask"
      onClick={() => {
        carry(birth, question);
        trackPrepayAsk();
      }}
      className="mt-1.5 block py-1 text-center text-[12px] leading-[1.5] tracking-tight whitespace-nowrap text-white/60"
      data-testid="ask-one"
    >
      <span className="underline underline-offset-2">{ask}</span>
      <span className="block">{price}</span>
    </Link>
  );
}
