"use client";

import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import { CharacterPortrait } from "./CharacterPortrait";

const EMPATHY = [
  "열심히 사는데 왜 제자리 같을까",
  "이 사람이 맞는 걸까",
  "돈은 왜 안 모일까",
] as const;

const FAQS = [
  {
    q: "태어난 시간 몰라도 돼?",
    a: "괜찮아. 시주를 빼고 삼주로 풀어줄게. 다만 자녀운·말년운은 출생시를 알면 더 정확해져.",
  },
  {
    q: "언제 받아?",
    a: "보통 3분 안에 화면과 메일로 와. 늦어지면 완성되는 즉시 메일로 보내줄게.",
  },
  {
    q: "내 정보 저장돼?",
    a: "발송이 끝나면 사주 정보와 리포트는 지워. 늦어도 72시간 뒤엔 자동으로 삭제돼.",
  },
  {
    q: "환불은?",
    a: "AI 리포트 생성이 시작되면 디지털 콘텐츠 특성상 청약철회가 제한돼. 다만 미발송·오류는 전액 환불해.",
  },
] as const;

type Props = {
  product: Product;
  character: Character;
  productTitle: string;
  mainYear: number;
  onStart: () => void;
};

export function Landing({ product, character, productTitle, mainYear, onStart }: Props) {
  const { theme } = product;

  return (
    <div className="relative flex min-h-dvh flex-col pb-24" style={{ color: "#F5F0E8" }}>
      <header className="px-5 pt-5 text-center text-[11px] tracking-wide text-white/55">{productTitle}</header>

      <section className="flex flex-1 flex-col items-center px-5 pt-6 text-center">
        <CharacterPortrait src={character.images.focus} alt={character.name} size={180} />
        <h1 className="mt-6 font-serif text-[22px] leading-snug font-semibold tracking-tight">
          {product.landing.hook}
        </h1>
        <p className="mt-3 text-[14px] leading-relaxed text-white/75">{product.landing.sub}</p>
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

      <section className="mt-12 px-5">
        <h2 className="font-serif text-[17px] font-semibold">무엇을 알려주나</h2>
        <div
          className="relative mt-4 overflow-hidden rounded-2xl p-4"
          style={{ background: "rgba(255,255,255,0.06)" }}
          aria-hidden
        >
          <div className="pointer-events-none grid grid-cols-4 gap-1.5 blur-[2.5px] select-none">
            {Array.from({ length: 12 }, (_, i) => (
              <div
                key={i}
                className="flex h-10 items-center justify-center rounded-md text-[11px] text-white/50"
                style={{ background: "rgba(255,255,255,0.08)" }}
              >
                {i + 1}월
              </div>
            ))}
          </div>
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `linear-gradient(to top, ${theme.main}e6, transparent 55%)`,
            }}
          />
        </div>
        <p className="mt-3 text-[14px] leading-relaxed text-white/75">
          {mainYear}년 몇 월에 기회가 오는지까지. 올해 맞혔는지부터 확인해봐.
        </p>
      </section>

      <section className="mt-12 px-5">
        <h2 className="font-serif text-[17px] font-semibold">자주 묻는 질문</h2>
        <ul className="mt-3 divide-y divide-white/10">
          {FAQS.map((item) => (
            <li key={item.q}>
              <details className="group py-3">
                <summary className="cursor-pointer list-none text-[14px] font-medium marker:content-none">
                  <span className="flex items-center justify-between gap-3">
                    {item.q}
                    <span className="text-white/40 transition group-open:rotate-45">+</span>
                  </span>
                </summary>
                <p className="mt-2 text-[13px] leading-relaxed text-white/65">{item.a}</p>
              </details>
            </li>
          ))}
        </ul>
      </section>

      <footer className="mt-10 px-5 pb-6 text-center text-[11px] leading-relaxed text-white/40">
        {character.name}는 가상 캐릭터예요.
        <br />본 서비스는 명리학에 기반한 참고용 콘텐츠입니다.
      </footer>

      <div
        className="fixed inset-x-0 bottom-0 z-20 flex justify-center"
        style={{ background: `linear-gradient(to top, ${theme.main} 70%, transparent)` }}
      >
        <div className="w-full max-w-[375px] px-5 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onStart}
            className="w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F] transition active:scale-[0.99]"
            style={{ background: theme.accent }}
          >
            {product.landing.cta}
          </button>
        </div>
      </div>
    </div>
  );
}
