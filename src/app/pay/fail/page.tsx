import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { TrackPayFail } from "./TrackPayFail";

export const metadata: Metadata = {
  title: "결제가 완료되지 않았어요",
  robots: { index: false, follow: false },
};

/** 토스가 붙여 주는 오류 코드를 쉬운 말로. 없는 코드는 기본 문장 */
const PLAIN: Record<string, string> = {
  PAY_PROCESS_CANCELED: "결제를 취소했어.",
  PAY_PROCESS_ABORTED: "결제가 중간에 멈췄어.",
  REJECT_CARD_COMPANY: "카드사에서 결제를 거절했어. 다른 카드로 해 볼래?",
  INVALID_CARD_EXPIRATION: "카드 유효기간을 다시 확인해 줘.",
  EXCEED_MAX_AMOUNT: "결제 한도를 넘었어. 다른 결제수단으로 해 볼래?",
  NOT_ENOUGH_BALANCE: "잔액이 부족해. 다른 결제수단으로 해 볼래?",
};

type Props = { searchParams: Promise<{ code?: string | string[] }> };

/** 결제 실패·취소 뒤 돌아오는 화면. "다시 결제하기"는 첫 화면으로 가고, 첫 화면이 저장된 입력으로 결제 전 화면을 복원한다. */
async function FailBody({ searchParams }: Props) {
  await connection();
  const { code } = await searchParams;
  const c = Array.isArray(code) ? code[0] : code;
  const text = (c && PLAIN[c]) || "결제가 완료되지 않았어. 결제된 금액은 없어.";
  return (
    <main className="mx-auto flex min-h-dvh max-w-[375px] flex-col items-center justify-center gap-4 bg-[#1A1228] px-6 text-center text-white">
      <TrackPayFail code={c ?? ""} />
      <p className="text-[15px] font-semibold">결제가 완료되지 않았어</p>
      <p className="text-[13.5px] text-white/75" role="alert">{text}</p>
      <Link href="/" className="rounded-xl bg-[#F5C76B] px-6 py-3 text-[14px] font-semibold text-[#2B1E3F]" data-testid="retry-pay">다시 결제하기</Link>
    </main>
  );
}

export default function Page(props: Props) {
  return (
    <Suspense fallback={null}>
      <FailBody {...props} />
    </Suspense>
  );
}
