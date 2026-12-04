"use client";

import type { MaritalStatus } from "@/lib/saju/marital";
import { useMemo, useState } from "react";
import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import {
  SECTION_ORDER,
  sectionTitle,
  type PreviewResult,
} from "@/lib/saju/preview";
import { devAsOfLocalToIso } from "@/lib/dev-asof";
import { HyeanAvatar } from "./HyeanAvatar";
import { SampleReportPreview } from "./SampleReportPreview";

const REFUND_NOTICE =
  "AI 리포트 생성이 시작되면 디지털 콘텐츠 특성상 청약철회가 제한되며, 미발송·오류는 전액 환불됩니다.";

const EXTRA_LINE =
  "A4 약 32장 · 보통 3분 안에 완성(늦어지면 완성 즉시 메일) · 신년 월별 운세 달력 파일 포함";

type Props = {
  product: Product;
  character: Character;
  productTitle: string;
  preview: PreviewResult;
  /** 질문을 쓰지 않았으면 질문 장 제목이 달라진다 */
  noQuestion?: boolean;
  onBack: () => void;
  /** 개발 환경 전용: 결제 대신 바로 리포트 생성을 시작한다 */
  onDevPay?: (devAsOf?: string) => void | Promise<void>;
  /** 기혼이면 연애·결혼 장 제목이 부부 기준으로 바뀐다 */
  /** 혼인 상태(장 제목이 상태별로 다르다) */
  marital?: MaritalStatus;
};

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function formatPrice(n: number): string {
  return n.toLocaleString("ko-KR");
}

export function Checkout({ product, character, productTitle, preview, onBack, onDevPay, marital = "unknown", noQuestion = false }: Props) {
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

  const titles = SECTION_ORDER.map((id) => sectionTitle(id, preview.years.main, marital, noQuestion));

  return (
    <div className="relative flex min-h-dvh flex-col pb-8" style={{ color: "#F5F0E8" }}>
      <header className="flex items-center gap-2 px-4 pt-5">
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg px-2 py-1 text-[13px] text-white/55 transition hover:text-white/80"
        >
          ← 뒤로
        </button>
        <p className="flex-1 text-center text-[11px] tracking-wide text-white/55">{productTitle}</p>
        <span className="w-10" aria-hidden />
      </header>

      <section className="flex flex-col items-center px-5 pt-6 text-center">
        <HyeanAvatar pose="hand" size={140} alt={character.name} />
        <p
          className="mt-5 max-w-[20rem] font-serif text-[16px] leading-relaxed"
          style={{ color: theme.accent }}
        >
          {preview.payment.hookLine}
        </p>
        <p className="mt-3 text-[14px] leading-relaxed text-white/75">
          {preview.payment.lockLine}
        </p>
      </section>

      <SampleReportPreview accent={theme.accent} />

      <section className="mt-8 px-5">
        <h2 className="font-serif text-[16px] font-semibold">포함 내역</h2>
        <ul className="mt-3 space-y-2">
          {titles.map((title) => (
            <li key={title} className="flex items-start gap-2 text-[13px] leading-snug text-white/80">
              <span
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: theme.accent }}
                aria-hidden
              />
              <span>{title}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[12px] leading-relaxed text-white/55">{EXTRA_LINE}</p>
      </section>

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
        <button
          type="button"
          disabled={!canPay}
          onClick={handlePay}
          className="mt-3 w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F] transition enabled:active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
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
