"use client";

import { useMemo, useState } from "react";
import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import {
  SECTION_ORDER,
  sectionTitle,
  type PreviewResult,
} from "@/lib/saju/preview";
import { devAsOfLocalToIso } from "@/lib/dev-asof";
import { CHAPTER_GUIDE } from "@/config/chapter-guide";
import { A4Gallery } from "./A4Gallery";
import { HyeanVideo } from "./HyeanVideo";

const REFUND_NOTICE =
  "AI 리포트 생성이 시작되면 디지털 콘텐츠 특성상 청약철회가 제한되며, 미발송·오류는 전액 환불됩니다.";

const EXTRA_LINE = "보통 3분 안에 완성돼(늦어지면 완성 즉시 메일로 보내줄게). 화면과 메일 둘 다로 받아.";

type Props = {
  product: Product;
  character: Character;
  productTitle: string;
  preview: PreviewResult;
  /** 질문을 쓰지 않았으면 질문 장 제목이 달라진다 */
  noQuestion?: boolean;
  onBack: () => void;
  /** 풀이에 쓰는 이름(없으면 '네 사주') */
  name?: string;
  /** 개발 환경 전용: 결제 대신 바로 리포트 생성을 시작한다 */
  onDevPay?: (devAsOf?: string) => void | Promise<void>;
  /** 기혼이면 연애·결혼 장 제목이 부부 기준으로 바뀐다 */
  married?: boolean;
};

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function formatPrice(n: number): string {
  return n.toLocaleString("ko-KR");
}

export function Checkout({ product, character, productTitle, preview, onBack, name, onDevPay, married = false, noQuestion = false }: Props) {
  const { theme } = product;
  const [email, setEmail] = useState("");
  const [emailConfirm, setEmailConfirm] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  // 개발 전용: 결제 시각(asOf). onDevPay가 있을 때(개발 빌드)만 입력칸이 보인다
  const [devAsOf, setDevAsOf] = useState("");

  const emailsMatch = email.trim() === emailConfirm.trim();
  const canPay = useMemo(() => {
    const e = email.trim();
    return isValidEmail(e) && emailsMatch && e.length > 0;
  }, [email, emailsMatch]);

  function handlePay() {
    if (!canPay) return;
    if (onDevPay && process.env.NODE_ENV !== "production") {
      setNotice("개발 모드: 결제 없이 리포트 생성을 시작해");
      void onDevPay(devAsOfLocalToIso(devAsOf) ?? undefined);
      return;
    }
    setNotice("결제 준비 중");
  }

  const years = preview.years;
  const titles = SECTION_ORDER.map((id) => sectionTitle(id, preview.years.main, married, noQuestion));

  return (
    <div className="relative flex min-h-dvh flex-col pb-8" style={{ color: "#F5F0E8" }}>
      {/* 맨 위: 아씨 영상(크게) */}
      <div className="relative">
        <HyeanVideo
          name="greet"
          mode="once"
          background={theme.main}
          feather
          alt={character.name}
          className="h-auto w-full"
          style={{ aspectRatio: "3 / 4" }}
        />
        <button
          type="button"
          onClick={onBack}
          className="pressable absolute top-4 left-3 rounded-full bg-black/35 px-3 py-1.5 text-[13px] text-white/85 backdrop-blur"
        >
          ← 뒤로
        </button>
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24"
          style={{ background: `linear-gradient(to top, ${theme.main}, transparent)` }}
        />
      </div>

      <section className="fade-up -mt-6 px-5 text-center">
        <p className="text-[11px] tracking-wide text-white/55">{productTitle}</p>
        <p className="mt-3 text-[12px] text-white/55">{name ? `${name}의 사주` : "네 사주"}</p>
        <p className="mt-1 font-serif text-[26px] font-semibold tracking-tight" style={{ color: theme.accent }}>
          {preview.chart.ilju}일주
        </p>
        <p className="mx-auto mt-3 max-w-[20rem] font-serif text-[16px] leading-relaxed">{preview.open.concernLine}</p>
        <p className="mt-3 text-[13px] leading-relaxed text-white/70">{preview.payment.lockLine}</p>
        <p className="mt-6 text-[12px] text-white/45" aria-hidden>
          ↓ 결제하면 이렇게 받아
        </p>
      </section>

      <section className="mt-8 px-5">
        <h2 className="font-serif text-[16px] font-semibold">풀이 {titles.length}개 장</h2>
        <p className="mt-1 text-[12px] text-white/55">장마다 맛보기 한 문장만 열어 뒀어. 나머지는 결제하면 이어져.</p>
        <ol className="mt-3 space-y-2.5">
          {SECTION_ORDER.map((id, i) => {
            const g = CHAPTER_GUIDE[id];
            return (
              <li
                key={id}
                className="rounded-2xl px-4 py-3.5"
                style={{ background: "rgba(255,255,255,0.05)" }}
              >
                <div className="flex items-baseline gap-2.5">
                  <span className="w-5 shrink-0 text-right text-[12px]" style={{ color: theme.accent }}>
                    {i + 1}
                  </span>
                  <h3 className="font-serif text-[15px] leading-snug font-semibold">{titles[i]}</h3>
                </div>
                {g ? (
                  <>
                    <p className="mt-1.5 pl-[30px] text-[12.5px] leading-relaxed text-white/60">{g.what}</p>
                    <p className="mt-2 pl-[30px] text-[13px] leading-relaxed text-white/85">
                      “{g.taste}
                      <span className="select-none blur-[4px]" aria-hidden>
                        {" "}
                        이어지는 풀이는 결제 뒤에 열려.
                      </span>
                      ”
                    </p>
                  </>
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="mt-10 px-5">
        <h2 className="font-serif text-[16px] font-semibold">{years.main}년 열두 달 운세 표</h2>
        <div className="mt-3 overflow-hidden rounded-2xl" style={{ background: "rgba(255,255,255,0.05)" }}>
          {Array.from({ length: 12 }, (_, i) => (
            <div
              key={i}
              className="flex items-center gap-3 border-b border-white/5 px-4 py-2 text-[12.5px] last:border-b-0"
            >
              <span className="w-9 shrink-0 text-white/80">{i + 1}월</span>
              <span className="w-14 shrink-0 select-none tracking-tight blur-[3px]" style={{ color: theme.accent }} aria-hidden>
                ★★★★☆
              </span>
              <span className="flex-1 truncate select-none text-white/50 blur-[4px]" aria-hidden>
                이 달의 흐름과 한 줄 조언
              </span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-white/50">달마다 방향·별점·한 줄 조언이 표로 들어가.</p>
      </section>

      <section className="mt-10 px-5">
        <h2 className="font-serif text-[16px] font-semibold">미래의 나에게서 온 편지</h2>
        <div
          className="mt-3 rounded-md px-5 py-5"
          style={{ background: "linear-gradient(180deg,#f7efdc,#f1e6cc)", color: "#3a2d1e", borderTop: `4px solid ${theme.accent}` }}
        >
          <p className="text-center text-[11px] tracking-[0.1em]" style={{ color: "#8a6f3b" }}>
            {years.main}년 12월 31일의 나에게서
          </p>
          <p className="mt-3 font-serif text-[14.5px] leading-[1.9]">
            여기까지 오느라 고생 많았어.
            <span className="select-none blur-[4px]" aria-hidden>
              {" "}
              돌아보니 그해에 네가 해낸 일들이 하나씩 떠올라서 이 편지를 써.
            </span>
          </p>
        </div>
      </section>

      <section className="mt-10 grid grid-cols-1 gap-3 px-5">
        <div className="flex items-center gap-4 rounded-2xl px-4 py-4" style={{ background: "rgba(255,255,255,0.05)" }}>
          <div className="grid h-24 w-14 shrink-0 grid-cols-3 gap-[2px] rounded-lg bg-black/40 p-1.5 ring-1 ring-white/15" aria-hidden>
            {Array.from({ length: 12 }, (_, i) => (
              <span key={i} className="rounded-[2px]" style={{ background: i % 3 === 0 ? theme.accent : "rgba(255,255,255,0.18)" }} />
            ))}
          </div>
          <div>
            <h3 className="font-serif text-[15px] font-semibold">1년 배경화면 달력</h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-white/60">{years.main}년 열두 달을 폰 잠금화면 이미지로 줘. 이번 달 흐름이 늘 눈에 보여.</p>
          </div>
        </div>
        <div className="flex items-center gap-4 rounded-2xl px-4 py-4" style={{ background: "rgba(255,255,255,0.05)" }}>
          <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-white/90 text-[#2B1E3F]" aria-hidden>
            <span className="text-[9px] font-bold text-red-500">JAN</span>
            <span className="text-[20px] leading-none font-bold">{years.main % 100}</span>
          </div>
          <div>
            <h3 className="font-serif text-[15px] font-semibold">캘린더 일정 파일(.ics)</h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-white/60">좋은 달·조심할 달이 내 캘린더에 한 번에 들어가.</p>
          </div>
        </div>
        <div className="flex items-center gap-4 rounded-2xl px-4 py-4" style={{ background: "rgba(255,255,255,0.05)" }}>
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-[18px] font-bold" style={{ background: `${theme.accent}26`, color: theme.accent }} aria-hidden>
            30일
          </div>
          <div>
            <h3 className="font-serif text-[15px] font-semibold">30일 열람</h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-white/60">메일로 받은 링크를 30일 동안 다시 열어 볼 수 있어. HTML·PDF 파일은 저장해 두면 계속 볼 수 있고.</p>
          </div>
        </div>
      </section>

      <A4Gallery accent={theme.accent} />

      <p className="mt-6 px-5 text-[12px] leading-relaxed text-white/55">{EXTRA_LINE}</p>

      <section className="mt-8 px-5">
        <p className="font-serif text-[28px] font-semibold tracking-tight">
          {formatPrice(product.price)}
          <span className="ml-1 text-[16px] font-medium text-white/70">원</span>
        </p>
      </section>

      <section className="mt-6 space-y-3 px-5">
        <label className="block">
          <span className="text-[12px] text-white/55">리포트 받을 이메일</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setNotice(null);
            }}
            className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-[14px] outline-none focus:border-white/35"
            placeholder="you@example.com"
          />
        </label>
        <label className="block">
          <span className="text-[12px] text-white/55">이메일 확인</span>
          <input
            type="email"
            autoComplete="email"
            value={emailConfirm}
            onChange={(e) => {
              setEmailConfirm(e.target.value);
              setNotice(null);
            }}
            className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-[14px] outline-none focus:border-white/35"
            placeholder="한 번 더 입력"
          />
        </label>
        {onDevPay && process.env.NODE_ENV !== "production" ? (
          <label className="block rounded-xl border border-dashed border-white/25 p-3" data-dev-only="asof">
            <span className="text-[12px] text-white/55">[개발 전용] 결제 시각(한국 시간, 비우면 서버 기준)</span>
            <input
              type="datetime-local"
              value={devAsOf}
              onChange={(e) => setDevAsOf(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-[13px] outline-none"
            />
          </label>
        ) : null}
        {emailConfirm.trim() && !emailsMatch ? (
          <p className="text-[12px] text-red-300" role="alert">
            두 이메일이 달라. 다시 확인해 줘.
          </p>
        ) : null}
      </section>

      <section className="mt-8 px-5">
        <p className="text-[11px] leading-relaxed text-white/45">{REFUND_NOTICE}</p>
        {/* 약관 동의 체크박스 자리(나중에 채운다) */}
        <div data-slot="terms-agreement" className="min-h-[3.5rem]" aria-hidden />
        <button
          type="button"
          disabled={!canPay}
          onClick={handlePay}
          className="mt-3 w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F] pressable disabled:cursor-not-allowed disabled:opacity-40"
          style={{ background: theme.accent }}
        >
          {formatPrice(product.price)}원으로 전체 풀이 받기
        </button>
        {notice ? (
          <p className="mt-3 text-center text-[13px]" style={{ color: theme.accent }} role="status">
            {notice}
          </p>
        ) : null}
      </section>
    </div>
  );
}
