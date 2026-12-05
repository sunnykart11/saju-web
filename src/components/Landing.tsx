"use client";

import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import { BlurredMonthCalendar } from "./BlurredMonthCalendar";
import { HyeanVideo } from "./HyeanVideo";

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
    a: "발송이 끝나면 입력한 사주 정보는 바로 지워. 리포트는 메일 링크가 열려 있는 30일 동안만 보관하고, 그 뒤엔 자동으로 삭제돼.",
  },
  {
    q: "환불은?",
    a: "AI 리포트 생성이 시작되면 디지털 콘텐츠 특성상 청약철회가 제한돼. 다만 미발송 오류는 전액 환불해.",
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
        <HyeanVideo
          name="greet"
          mode="once"
          background={product.theme.main}
          feather
          alt={character.name}
          className="h-auto w-[230px]"
          style={{ aspectRatio: "3 / 4" }}
        />
        <h1 className="whitespace-pre-line mt-6 font-serif text-[22px] leading-snug font-semibold tracking-tight">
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
        <BlurredMonthCalendar year={mainYear} accent={theme.accent} mainColor={theme.main} />
        <div className="mt-3 space-y-4 text-center text-[14px] leading-relaxed text-white/75">
          <p>
            지나온 {mainYear - 1}년,
            <br />유난히 힘들었던 때,
            <br />꽤나 일이 잘 풀리던 때가 있었지?
            <br />그 시기가 네 사주에도 나타나는지 먼저 짚어볼게.
          </p>
          <p>
            {mainYear}년엔
            <br />돈이 움직이는 달,
            <br />일의 기회가 열리는 때,
            <br />인연의 기회가 열리는 때,
            <br />조심해야 할 시기까지
          </p>
          <p>
            평생의 큰 흐름부터
            <br />열두 달의 운세까지
            <br />하나씩 펼쳐 보여줄게
          </p>
        </div>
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
