"use client";

import { useEffect, useState } from "react";
import { displayPrice, priceAfterPromo, PROMO, type PriceInfo } from "@/config/pricing";

const won = (n: number) => n.toLocaleString("ko-KR");
/** 카운트다운은 특가 마지막 하루에만 보인다 */
const LAST_DAY_MS = 86_400_000;

/** 남은 시간 "02:28:41". 1초가 안 남아도 00:00:01로 적는다(0이 되는 순간 가격이 바뀐다) */
export function leftText(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

/**
 * 지금 시각(ms). 특가가 끝날 때까지 1초마다 바뀌고, 끝나면 멈춘다. 폰을 껐다 켜도 다음 박자에 맞는다.
 * step이 "end"면 끝나는 순간에만 바뀐다(큰 화면을 1초마다 다시 그리지 않게).
 */
export function useSaleNow(endsAt: string | null, start: number, step: "second" | "end" = "second"): number {
  const [now, setNow] = useState(start);
  useEffect(() => {
    if (!endsAt) return;
    const end = Date.parse(endsAt);
    let timer = setTimeout(run, 0);
    function run() {
      const t = Date.now();
      if (step === "second" || t >= end) setNow(t);
      if (t < end) timer = setTimeout(run, (end - t) % 1000 || 1000);
    }
    return () => clearTimeout(timer);
  }, [endsAt, step]);
  return now;
}

/** 지금 가격(글자만). 화면을 켜 둔 채 특가가 끝나면 그 순간 새 가격으로 바뀐다 */
export function LivePrice({ price, start }: { price: PriceInfo; start: number }) {
  const now = useSaleNow(price.promoEndsAt, start, "end");
  return `${won(displayPrice(price, new Date(now)).amount)}원`;
}

/**
 * 가격 옆 카운트다운(2026-12-31 사용자 결정): 특가가 끝나기까지 남은 시간과 그 뒤 가격. 실제로 오를 때만, 마지막 하루에만 보인다.
 *  - strip: 첫 화면 혜안아씨 카드 맨 아래 띠 / box: 결제 직전 화면 가격 아래 / line: 결제 버튼 바로 위
 */
export function SaleCountdown({ price, start, look, accent = "#C9A35B" }: { price: PriceInfo; start: number; look: "strip" | "box" | "line"; accent?: string }) {
  const now = useSaleNow(price.promoEndsAt, start);
  const next = priceAfterPromo(price);
  const left = price.promoEndsAt ? Date.parse(price.promoEndsAt) - now : 0;
  if (next == null || left <= 0 || left > LAST_DAY_MS) return null;
  const clock = leftText(left);

  if (look === "line") {
    return (
      <p className="mx-auto mb-2 w-fit rounded-full border px-3 py-1 text-[12.5px] whitespace-nowrap text-[#F7EFDC]" style={{ borderColor: `${accent}80`, background: "#1d1330" }} data-testid="sale-line">
        <b role="timer" className="font-semibold tabular-nums" style={{ color: accent }}>
          {clock}
        </b>{" "}
        뒤 {won(next)}원으로 올라
      </p>
    );
  }
  const after = `${PROMO.endsWord} 지나면 ${won(next)}원으로 올라`;
  if (look === "strip") {
    return (
      <span className="flex flex-wrap items-center justify-center gap-x-2 border-t border-[#C9A35B]/40 bg-[#1d1330]/60 px-2.5 py-2 text-[12px] whitespace-nowrap text-[#F7EFDC]" data-testid="sale-strip">
        <span>{after}</span>
        <b role="timer" className="text-[14px] font-semibold tabular-nums text-[#E9D08A]">
          {clock}
        </b>
      </span>
    );
  }
  return (
    <div className="mt-3 rounded-2xl border px-4 py-3 text-center" style={{ borderColor: `${accent}80`, background: `${accent}1f` }} data-testid="sale-box">
      <p className="text-[13.5px] text-white/90">{after}</p>
      <p role="timer" className="mt-1.5 text-[30px] leading-none font-bold tracking-wide tabular-nums" style={{ color: accent }}>
        {clock}
      </p>
    </div>
  );
}
