"use client";

import { useEffect, useRef, useState } from "react";
import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import { CONCERN_BUTTONS, INTAKE_ASK, INTAKE_ASK_SUB } from "@/config/intake-lines";
import type { Concern } from "@/lib/birth";
import { trackFormStart, trackIntakeStep } from "@/lib/analytics-events";
import { trackMetaWhenLoaded } from "@/lib/metaPixel";
import { priceInfo } from "@/config/pricing";
import { HeroStill } from "./HeroStill";
import { loadLastReport } from "@/lib/last-report";

type Props = {
  product: Product;
  character: Character;
  productTitle: string;
  mainYear: number;
  /** 첫 화면에서 고민을 고르면 바로 입력 단계로 */
  onPickConcern: (concern: Concern) => void;
};

/**
 * 첫 화면(2026-12-22): 아씨 정지 이미지 → 첫 질문 + 고민 버튼 6개(폰 첫 화면 안에). 후기·소개·미리보기는 두지 않는다(후기는 결제 직전 화면에).
 */
export function Landing({ product, character, productTitle, onPickConcern }: Props) {
  const viewSent = useRef(false);
  // 이 브라우저에서 만든 리포트가 있으면(30일 안) 맨 아래에 "만들던 리포트 보기"(2026-12-24: 이메일 없이 닫은 사람이 돌아올 길)
  const [lastReport, setLastReport] = useState<string | null>(null);
  useEffect(() => {
    queueMicrotask(() => setLastReport(loadLastReport()));
  }, []);

  // 상품 소개 화면 진입(Meta ViewContent). 값은 상품명·가격만
  useEffect(() => {
    if (viewSent.current) return;
    viewSent.current = true;
    // 픽셀 코드가 실행될 때까지 기다렸다 보낸다(바로 보내면 fbq가 없어 버려졌다)
    void trackMetaWhenLoaded("ViewContent", { content_name: productTitle, content_category: "saju", value: (priceInfo(product.id) ?? { amount: product.price }).amount, currency: "KRW" });
  }, [productTitle, product.id, product.price]);

  function pick(c: Concern) {
    trackFormStart();
    trackIntakeStep("step_concern");
    onPickConcern(c);
  }

  return (
    <div className="relative flex min-h-dvh flex-col pb-8" style={{ color: "#F5F0E8" }}>
      <header className="px-5 pt-5 text-center text-[11px] tracking-wide text-white/55">{productTitle}</header>

      <div className="px-5 pt-2">
        <HeroStill alt={character.name} />
      </div>

      {/* 아씨 바로 아래: 첫 질문 + 고민 버튼 6개(한 번 누르면 바로 입력 단계). 폰 첫 화면 안에 다 보이게(2026-12-22: 후기를 사이에 두면 버튼 4개가 화면 밖으로 밀렸다) */}
      <section className="-mt-1 px-5 text-center" data-testid="landing-ask">
        {/* 한 줄로 끝나게: 폰 폭에 맞춰 글자 크기를 줄이고 줄을 넘기지 않는다(2026-12-22: 21px에서 '야?'가 다음 줄로 넘어갔다) */}
        <h1 className="font-serif text-[clamp(15px,4.6vw,19px)] leading-snug font-semibold tracking-tight whitespace-nowrap">{INTAKE_ASK}</h1>
        <p className="mt-1.5 text-[13px] text-white/65">{INTAKE_ASK_SUB}</p>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          {CONCERN_BUTTONS.map((b) => (
            <button key={b.value} type="button" onClick={() => pick(b.value)} className="pressable rounded-2xl border border-white/15 py-3.5 text-[15px] font-medium" style={{ background: "rgba(255,255,255,0.06)" }} data-testid="concern-button">
              {b.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-[12px] text-white/50">무료로 먼저 맛보기 · 1분이면 돼</p>
        {lastReport ? (
          <a href={lastReport} className="mt-3 inline-block text-[12.5px] text-[#E9D08A] underline underline-offset-2" data-testid="last-report">
            만들던 내 리포트 보기
          </a>
        ) : null}
      </section>
    </div>
  );
}
