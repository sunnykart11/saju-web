"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { MeInfo } from "@/app/api/member/me/route";
import { leftText, useSaleNow } from "@/components/SaleCountdown";
import { DEAL_PACK, DEAL_PERCENT, POUCH_DEAL } from "@/config/pouch";
import { trackDeal } from "@/lib/analytics-events";
import { PouchArt } from "./PouchArt";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 이번 방문(탭)에 창을 띄운 할인이 끝나는 시각. 저장소를 못 쓰면 화면을 새로 열 때까지만 기억한다 */
const KEY = "saju-web:deal-seen";
let shown = "";
/** 이 할인의 창을 이번 방문에 이미 봤는가. 로그아웃하고 새로 가입하면 끝나는 시각이 달라 다시 보인다(같은 할인도 읽을 때마다 몇 초는 다르다) */
function seen(endsAt: string): boolean {
  let end = shown;
  try {
    end = sessionStorage.getItem(KEY) ?? end;
  } catch {
    // 위의 변수로 본다
  }
  return Math.abs(Date.parse(end) - Date.parse(endsAt)) < 10_000;
}
function markSeen(endsAt: string): void {
  shown = endsAt;
  try {
    sessionStorage.setItem(KEY, endsAt);
  } catch {
    // 위의 변수로만 기억한다
  }
}

/**
 * 가입 뒤 24시간 할인 창을 한 방문에 한 번 띄운다(2027-01-01 사용자 결정). 할인 중인 회원이 아니거나 그 값에 이미 샀으면 아무것도 하지 않는다.
 * on: 지금 띄워도 되는가(대화창은 답이 다 나온 뒤에만) · delay: 그 뒤로 기다리는 시간(ms). 글을 쓰는 중이면 다 쓸 때까지 더 기다린다.
 */
export function DealOffer({ me, on = true, delay = 0 }: { me: MeInfo | null; on?: boolean; delay?: number }) {
  const [open, setOpen] = useState(false);
  const deal = me?.member?.deal;
  const endsAt = deal && !deal.bought ? deal.endsAt : undefined;

  useEffect(() => {
    if (!on || !endsAt || seen(endsAt)) return;
    let timer = setTimeout(function show() {
      if (document.activeElement?.matches("input,textarea,select")) return void (timer = setTimeout(show, 1000));
      markSeen(endsAt);
      setOpen(true);
      trackDeal("deal_view");
    }, delay);
    return () => clearTimeout(timer);
  }, [on, endsAt, delay]);

  // 떠난 화면은 지워지지 않고 숨어 있다. 돌아왔을 때 창이 열려 있지 않게 한다
  useEffect(() => () => queueMicrotask(() => setOpen(false)), []);

  return open && endsAt ? <DealPopup endsAt={endsAt} onClose={() => setOpen(false)} /> : null;
}

/** 지금 할인 중인가. 끝나는 순간에만 바뀐다. 시각을 읽지 않고 시작하므로 서버에서 미리 그리는 화면에서도 쓴다 */
export function useOnSale(endsAt: string | undefined): boolean {
  const now = useSaleNow(endsAt ?? null, 0, "end");
  return endsAt !== undefined && Date.parse(endsAt) > now;
}
/** 할인이 끝나기까지 남은 시간(ms). 1초마다 바뀐다 */
function useDealLeft(endsAt: string): number {
  const [start] = useState(() => Date.now());
  return Math.max(0, Date.parse(endsAt) - useSaleNow(endsAt, start));
}

/** 충전 화면의 묶음 아래에 적는 남은 시간 */
export function DealClock({ endsAt }: { endsAt: string }) {
  const left = useDealLeft(endsAt);
  return left ? (
    <>
      이벤트 종료까지{" "}
      <b role="timer" className="font-semibold tabular-nums">
        {leftText(left)}
      </b>
    </>
  ) : (
    "이벤트 종료"
  );
}

/** 전체 화면 할인 창: 붉은 복주머니 → 가격 → 남은 시간. 시간이 다 되면 '이벤트 종료' */
export function DealPopup({ endsAt, onClose }: { endsAt: string; onClose: () => void }) {
  const left = useDealLeft(endsAt);
  return (
    <div
      className="screen-enter fixed inset-0 z-[60] overflow-y-auto overscroll-contain text-[#F7EFDC]"
      style={{ background: "radial-gradient(90% 46% at 50% 38%, #6b2340 0%, #3a2146 52%, #1d1330 100%)" }}
      role="dialog"
      aria-modal="true"
      aria-label={`복주머니 ${POUCH_DEAL.hours}시간 할인`}
      data-testid="deal-popup"
    >
      <div className="mx-auto flex min-h-full max-w-[375px] flex-col px-6 pt-2 pb-5 text-center">
        <button type="button" onClick={onClose} className="-mr-3 self-end px-3 py-2 text-[14px] text-white/65">
          닫기
        </button>
        <div className="my-auto">
          <p className="mx-auto w-fit rounded-full border border-[#E9D08A]/60 px-3.5 py-1 text-[13px] font-semibold text-[#E9D08A]">새로 가입한 너에게만 {POUCH_DEAL.hours}시간 한정</p>
          <h2 className="mt-3 font-serif text-[27px] leading-tight font-bold tracking-tight">복주머니 10개 + 1개</h2>
          {/* 낮은 화면에서도 받기 버튼까지 한눈에 보이게 그림이 화면 높이에 맞춰 줄고 늘어난다 */}
          <PouchArt className="mx-auto mt-2 h-auto w-[150px] supports-[height:1dvh]:w-[clamp(100px,calc(100dvh-450px),230px)]" />
          <div className={`mt-1.5 ${left ? "" : "opacity-40"}`} data-testid="deal-price">
            <p className="text-[16px] text-white/60">
              <s>{won(DEAL_PACK.price)}</s>
              <span className="ml-2 rounded-md bg-[#E5393B] px-1.5 py-0.5 text-[13px] font-bold text-white">{DEAL_PERCENT}%</span>
            </p>
            <p className="mt-0.5 text-[38px] leading-tight font-bold tracking-tight text-[#FF6B60]">{won(POUCH_DEAL.price)}</p>
          </div>
          <div className="mx-auto mt-3 w-fit min-w-[210px] rounded-2xl bg-black/30 px-5 py-2.5" data-testid="deal-clock">
            {left ? (
              <>
                <p className="text-[12.5px] text-white/75">이벤트 종료까지</p>
                <p role="timer" className="text-[28px] leading-tight font-bold tracking-wide tabular-nums text-[#E9D08A]">
                  {leftText(left)}
                </p>
              </>
            ) : (
              <p className="py-2 text-[20px] font-bold">이벤트 종료</p>
            )}
          </div>
        </div>
        {left ? (
          <Link href="/pouch" onClick={() => trackDeal("deal_click")} className="pressable mt-4 block rounded-xl py-4 text-[16.5px] font-bold text-[#2B1E3F]" style={{ background: "linear-gradient(135deg,#E9D08A,#C9A35B)" }} data-testid="deal-go">
            {won(POUCH_DEAL.price)}에 {DEAL_PACK.count}개 받기
          </Link>
        ) : null}
        <button type="button" onClick={onClose} className="mt-3 w-full py-1 text-[13.5px] text-white/60 underline underline-offset-4">
          {left ? "다음에 할게" : "닫기"}
        </button>
      </div>
    </div>
  );
}
