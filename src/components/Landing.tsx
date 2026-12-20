"use client";

import { useEffect, useRef, useState } from "react";
import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import { DELIVERABLES } from "@/config/chapter-guide";
import { CONCERN_BUTTONS, INTAKE_ASK, INTAKE_ASK_SUB } from "@/config/intake-lines";
import type { Concern } from "@/lib/birth";
import { trackCtaClick, trackFormStart, trackIntakeStep } from "@/lib/analytics-events";
import { trackMeta } from "@/lib/metaPixel";
import { SECTION_ORDER, sectionTitle } from "@/lib/report-v2/outline";
import { A4Gallery } from "./A4Gallery";
import { LandingReviews } from "./LandingReviews";
import { TypewriterBlock } from "./TypewriterBlock";
import { WallpaperExample } from "./WallpaperExample";

const EMPATHY = [
  "열심히 사는데 왜 제자리 같을까",
  "이 사람이 맞는 걸까",
  "돈은 왜 안 모일까",
] as const;

type Props = {
  product: Product;
  character: Character;
  productTitle: string;
  mainYear: number;
  /** 첫 화면에서 고민을 고르면 바로 입력 단계로 */
  onPickConcern: (concern: Concern) => void;
};

/** 첫 화면 아씨 정지 이미지(영상 마지막 장면, 흰 바탕을 지운 WebP 약 22KB — scripts/make-hero-still.py) */
const HERO_STILL = "/characters/hyean/hanbok-still.webp";

export function Landing({ product, character, productTitle, mainYear, onPickConcern }: Props) {
  const { theme } = product;
  const viewSent = useRef(false);
  const askRef = useRef<HTMLDivElement>(null);
  /** 첫 질문(고민 버튼)이 화면에 보이는 동안은 하단 버튼을 숨긴다(같은 행동이 두 번 보이지 않게) */
  const [askVisible, setAskVisible] = useState(true);

  useEffect(() => {
    const el = askRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => setAskVisible(entries.some((e) => e.isIntersecting)));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  function pick(c: Concern) {
    trackFormStart();
    trackIntakeStep("step_concern");
    onPickConcern(c);
  }

  // 상품 소개 화면 진입(Meta ViewContent). 값은 상품명·가격만
  useEffect(() => {
    if (viewSent.current) return;
    viewSent.current = true;
    trackMeta("ViewContent", { content_name: productTitle, content_category: "saju", value: product.price, currency: "KRW" });
  }, [productTitle, product.price]);

  return (
    <div className="relative flex min-h-dvh flex-col" style={{ color: "#F5F0E8" }}>
      <header className="px-5 pt-5 text-center text-[11px] tracking-wide text-white/55">{productTitle}</header>

      {/* 첫 화면: 아씨 + 첫 질문 + 고민 버튼(한 번 누르면 바로 입력 단계). 스크롤 없이 보이게 */}
      <section className="flex flex-col items-center px-5 pt-2 text-center" data-testid="landing-ask">
        {/* eslint-disable-next-line @next/next/no-img-element -- 첫 화면 정지 이미지(가볍게) */}
        <img src={HERO_STILL} alt={character.name} width={576} height={432} fetchPriority="high" className="h-auto w-full max-w-[300px]" style={{ maskImage: "linear-gradient(to bottom, #000 82%, transparent)", WebkitMaskImage: "linear-gradient(to bottom, #000 82%, transparent)" }} />
        <h1 className="-mt-2 font-serif text-[22px] leading-snug font-semibold tracking-tight">{INTAKE_ASK}</h1>
        <p className="mt-2 text-[13.5px] text-white/70">{INTAKE_ASK_SUB}</p>
        <div ref={askRef} className="mt-5 grid w-full grid-cols-2 gap-2.5">
          {CONCERN_BUTTONS.map((b) => (
            <button key={b.value} type="button" onClick={() => pick(b.value)} className="pressable rounded-2xl border border-white/15 py-3.5 text-[15px] font-medium" style={{ background: "rgba(255,255,255,0.06)" }} data-testid="concern-button">
              {b.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-[12px] text-white/50">무료로 먼저 맛보기 · 1분이면 돼</p>
      </section>

      <section className="mt-10 space-y-3 px-5">
        {EMPATHY.map((line) => (
          <p
            key={line}
            className="rounded-2xl px-4 py-3 text-left text-[14px] leading-relaxed"
            style={{ background: "rgba(255,255,255,0.06)" }}
          >
            “{line}”
          </p>
        ))}
        <p className="pt-1 text-center text-[14px]" style={{ color: theme.accent }}>
          답은 네가 태어난 날에 이미 있어.
        </p>
      </section>

      {/* 후기: '답은 네가 태어난 날에 이미 있어.' 바로 아래(노출 승인된 후기가 없으면 칸이 없다) */}
      <LandingReviews accent={theme.accent} className="mt-6" />

      {/* 후기 바로 아래: 한 어절씩 뜨는 지난해·신년 안내 */}
      <section className="mt-10 px-5">
        <TypewriterBlock
          className="space-y-4 text-center text-[14px] leading-relaxed text-white/75"
          paragraphs={[
            [`지나온 ${mainYear - 1}년,`, "유난히 힘들었던 때,", "꽤나 일이 잘 풀리던 때가 있었지?", "그 시기가 네 사주에도 나타나는지 먼저 짚어볼게."],
            [`${mainYear}년엔`, "돈이 움직이는 달,", "일의 기회가 열리는 때,", "인연의 기회가 열리는 때,", "조심해야 할 시기까지"],
            ["평생의 큰 흐름부터", "열두 달의 운세까지", "하나씩 펼쳐 보여줄게"],
          ]}
        />
      </section>

      <section className="mt-12 px-5">
        <h2 className="font-serif text-[17px] font-semibold">무엇을 알려주나</h2>
      </section>

      {/* 결제 전 화면과 같은 PDF 미리보기·배경화면 달력 예시 */}
      <A4Gallery accent={theme.accent} className="mt-4" />
      <WallpaperExample year={mainYear} accent={theme.accent} />

      {/* 결제하면 받는 리포트 목차(outline.ts 순서표). 혼인 상태·질문을 아직 모르니 기본 제목 */}
      <section className="mt-10 px-5" data-testid="landing-toc">
        <h2 className="font-serif text-[16px] font-semibold">리포트 목차</h2>
        <ol className="mt-3 space-y-1.5 rounded-2xl px-4 py-4" style={{ background: "rgba(255,255,255,0.06)" }}>
          {SECTION_ORDER.map((id, i) => (
            <li key={id} className="flex items-baseline gap-2.5 text-[14px] leading-snug">
              <span className="w-5 shrink-0 text-right text-[12px]" style={{ color: theme.accent }}>{i + 1}</span>
              <span className="font-serif">{sectionTitle(id, mainYear)}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-center text-[12px] leading-relaxed text-white/55">
          {DELIVERABLES.filter((d) => d.key !== "letter").map((d) => d.title).join(" · ")}까지 함께 받아.
        </p>
      </section>

      {/* 첫 질문이 화면 밖으로 나가면 나타나는 하단 버튼: 누르면 첫 질문으로 올라간다. fixed는 화면 전환 애니메이션(screen-enter의 transform) 안에서 페이지 끝에 놓이므로 결제 전 화면처럼 sticky */}
      <div
        className={`sticky bottom-0 z-20 mt-10 transition-opacity ${askVisible ? "pointer-events-none opacity-0" : "opacity-100"}`}
        aria-hidden={askVisible}
        style={{ background: `linear-gradient(to top, ${theme.main} 70%, transparent)` }}
      >
        <div className="w-full px-5 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => {
              trackCtaClick();
              // 첫 질문으로 올라간다(고민을 고르면 입력이 시작된다)
              askRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            }}
            className="w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F] pressable"
            style={{ background: theme.accent }}
          >
            {product.landing.cta}
          </button>
        </div>
      </div>
    </div>
  );
}
