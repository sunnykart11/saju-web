"use client";

import { useState } from "react";
import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import { intakeLine, QUESTION_EXAMPLES } from "@/config/intake-lines";
import { HOUR_OPTIONS, MINUTE_OPTIONS, type BirthFormValues } from "@/lib/birth";
import { trackFormSubmit, trackIntakeStep } from "@/lib/analytics-events";
import { HeroStill } from "./HeroStill";
import { WordReveal } from "./WordReveal";

/** 입력 단계(고민은 첫 화면에서 이미 골랐다) */
export const INTAKE_ORDER = ["birth", "time", "gender", "name", "question"] as const;
export type IntakeStep = (typeof INTAKE_ORDER)[number];

type Props = {
  product: Product;
  character: Character;
  productTitle: string;
  /** 첫 화면에서 고른 고민이 들어 있다. 새로고침이면 이전 입력값 */
  initial: BirthFormValues;
  /** 새로고침 뒤 이어서 시작할 단계 */
  startStep?: IntakeStep;
  /** 단계가 바뀔 때마다(이 탭에 저장해 새로고침 뒤 이어 간다) */
  onProgress?: (values: BirthFormValues, step: IntakeStep) => void;
  onSubmit: (values: BirthFormValues) => void;
  /** 첫 단계에서 뒤로 → 첫 화면 */
  onBack: () => void;
};

const BIRTH_YEARS = Array.from({ length: 2100 - 1920 + 1 }, (_, i) => 2100 - i);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

/** 이름 단계를 넘어갈 수 있는가(이름 + 필수 동의 둘) */
export function canPassName(v: Pick<BirthFormValues, "name" | "agreeAge" | "agreePrivacy">): boolean {
  return v.name.trim().length > 0 && v.agreeAge && v.agreePrivacy;
}

/**
 * 한 화면 한 액션 입력: 생년월일 → 시간 → 성별 → 호칭(+필수 동의) → 질문(선택, 건너뛰기).
 * 화면마다 첫 화면과 같은 아씨 이미지 아래 말풍선이 한 어절씩 나타나고(입력칸·버튼은 바로 아래, 빈 공간 없이), 진행 점과 뒤로 버튼이 있다. 성별·'몰라'·건너뛰기는 누르면 바로 넘어간다.
 */
export function IntakeSteps({ product, character, productTitle, initial, startStep = "birth", onProgress, onSubmit, onBack }: Props) {
  const [values, setValues] = useState<BirthFormValues>(initial);
  const [step, setStep] = useState<IntakeStep>(startStep);
  const [notice, setNotice] = useState<string | null>(null);
  const accent = product.theme.accent;
  const idx = INTAKE_ORDER.indexOf(step);

  const patch = <K extends keyof BirthFormValues>(key: K, value: BirthFormValues[K]) => setValues((p) => ({ ...p, [key]: value }));

  function go(next: IntakeStep, v: BirthFormValues = values) {
    setNotice(null);
    setStep(next);
    onProgress?.(v, next);
    try {
      window.scrollTo({ top: 0 });
    } catch {
      /* ignore */
    }
  }

  function back() {
    if (idx === 0) return onBack();
    go(INTAKE_ORDER[idx - 1]);
  }

  function finish(v: BirthFormValues) {
    trackIntakeStep("step_question");
    trackFormSubmit();
    onSubmit({ ...v, name: v.name.trim(), question: v.question.trim().slice(0, 100) });
  }

  const line = intakeLine(step, { concern: values.concern, name: values.name });
  const field = "w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-[15px] text-white outline-none focus:border-[var(--accent)]";
  const primary = "pressable w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F] disabled:opacity-40";
  const ghost = "pressable w-full rounded-xl border border-white/20 py-3.5 text-[15px] text-white/85";

  return (
    <div className="flex min-h-dvh flex-col px-5 pt-4 pb-10" style={{ color: "#F5F0E8" }} data-testid="intake" data-step={step}>
      <header className="flex items-center gap-2">
        <button type="button" onClick={back} className="pressable rounded-full px-2 py-1 text-[14px] text-white/70" aria-label="뒤로">
          ←
        </button>
        <p className="flex-1 text-center text-[11px] tracking-wide text-white/55">{productTitle}</p>
        <span className="w-6" />
      </header>
      {/* 진행 점: 고민(첫 화면)까지 6단계 중 몇 번째 */}
      <div className="mt-3 flex justify-center gap-1.5" aria-label={`6단계 중 ${idx + 2}단계`}>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="h-1.5 rounded-full transition-all" style={{ width: i === idx + 1 ? 18 : 6, background: i <= idx + 1 ? accent : "rgba(255,255,255,.2)" }} />
        ))}
      </div>

      {/* 첫 화면과 같은 아씨 이미지 + 아씨가 말하는 말풍선(꼬리가 아씨 쪽) */}
      <HeroStill alt={character.name} className="mt-1" />
      <div className="relative -mt-3 rounded-2xl px-4 py-3 text-center text-[16px] leading-relaxed" style={{ background: "rgba(247,239,220,0.96)", color: "#2B1E3F" }} data-testid="intake-bubble">
        <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45" style={{ background: "rgba(247,239,220,0.96)" }} aria-hidden />
        <WordReveal key={`${step}-${line}`} text={line} msPerWord={110} className="relative" />
      </div>

      <div className="mt-4">
        {step === "birth" ? (
          <div className="space-y-3">
            <div className="flex justify-center gap-1.5 text-[13px]">
              {(
                [
                  ["solar", "양력"],
                  ["lunar", "음력"],
                ] as const
              ).map(([code, label]) => (
                <button key={code} type="button" onClick={() => patch("calendar", code)} className={`rounded-full px-4 py-1.5 ${values.calendar === code ? "text-[#2B1E3F]" : "border border-white/20 text-white/70"}`} style={values.calendar === code ? { background: accent } : undefined}>
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <select className={field} value={values.year} onChange={(e) => patch("year", Number(e.target.value))} aria-label="출생 연도">
                {BIRTH_YEARS.map((y) => (
                  <option key={y} value={y} className="text-black">
                    {y}년
                  </option>
                ))}
              </select>
              <select className={field} value={values.month} onChange={(e) => patch("month", Number(e.target.value))} aria-label="출생 월">
                {MONTHS.map((m) => (
                  <option key={m} value={m} className="text-black">
                    {m}월
                  </option>
                ))}
              </select>
              <select className={field} value={values.day} onChange={(e) => patch("day", Number(e.target.value))} aria-label="출생 일">
                {DAYS.map((d) => (
                  <option key={d} value={d} className="text-black">
                    {d}일
                  </option>
                ))}
              </select>
            </div>
            {values.calendar === "lunar" ? (
              <label className="flex items-center justify-center gap-2 text-[13px] text-white/70">
                <input type="checkbox" checked={values.isLeapMonth} onChange={(e) => patch("isLeapMonth", e.target.checked)} />
                윤달
              </label>
            ) : null}
          </div>
        ) : null}

        {step === "time" ? (
          <div className="grid grid-cols-2 gap-2">
            <select className={field} value={values.hour} onChange={(e) => patch("hour", Number(e.target.value))} aria-label="시">
              {HOUR_OPTIONS.map((h) => (
                <option key={h} value={h} className="text-black">
                  {String(h).padStart(2, "0")}시
                </option>
              ))}
            </select>
            <select className={field} value={values.minute} onChange={(e) => patch("minute", Number(e.target.value))} aria-label="분">
              {MINUTE_OPTIONS.map((m) => (
                <option key={m} value={m} className="text-black">
                  {String(m).padStart(2, "0")}분
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {step === "gender" ? (
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ["F", "여자"],
                ["M", "남자"],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                className="pressable rounded-2xl border border-white/15 py-6 text-[17px] font-semibold"
                style={values.gender === code ? { borderColor: accent, color: accent } : undefined}
                onClick={() => {
                  const v = { ...values, gender: code };
                  setValues(v);
                  trackIntakeStep("step_gender");
                  go("name", v);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}

        {step === "name" ? (
          <div className="space-y-4">
            <input className={field} value={values.name} onChange={(e) => patch("name", e.target.value)} maxLength={20} autoComplete="nickname" placeholder="이름이나 애칭" aria-label="부를 이름" />
            <div className="space-y-2.5 rounded-2xl bg-white/5 px-3.5 py-3">
              <label className="flex items-start gap-2.5 text-[13px] leading-snug text-white/75">
                <input type="checkbox" className="mt-0.5" checked={values.agreeAge} onChange={(e) => patch("agreeAge", e.target.checked)} />
                <span>만 14세 이상입니다 (필수)</span>
              </label>
              <label className="flex items-start gap-2.5 text-[13px] leading-snug text-white/75">
                <input type="checkbox" className="mt-0.5" checked={values.agreePrivacy} onChange={(e) => patch("agreePrivacy", e.target.checked)} />
                <span>
                  개인정보 수집·이용 및 국외 이전에 동의합니다 (필수){" "}
                  <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 text-white/55">
                    보기
                  </a>
                </span>
              </label>
            </div>
          </div>
        ) : null}

        {step === "question" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {QUESTION_EXAMPLES[values.concern].map((q) => (
                <button key={q} type="button" onClick={() => patch("question", q)} className="rounded-full border border-white/20 px-3 py-1.5 text-[13px] text-white/80">
                  {q}
                </button>
              ))}
            </div>
            <textarea className={`${field} min-h-[96px] resize-none`} value={values.question} onChange={(e) => patch("question", e.target.value.slice(0, 100))} maxLength={100} placeholder="묻고 싶은 것 한 가지" aria-label="아씨에게 묻고 싶은 한 가지" />
            <p className="text-right text-[11px] text-white/40">{values.question.length}/100</p>
          </div>
        ) : null}
      </div>

      {notice ? <p className="mt-3 text-center text-[13px] text-red-300" role="alert">{notice}</p> : null}
      <div className="mt-4 space-y-2.5">
        {step === "birth" ? (
          <button type="button" className={primary} style={{ background: accent }} onClick={() => {
              trackIntakeStep("step_birth");
              go("time");
            }}>
            다음
          </button>
        ) : null}
        {step === "time" ? (
          <>
            <button type="button" className={primary} style={{ background: accent }} onClick={() => { const v = { ...values, timeUnknown: false }; setValues(v); trackIntakeStep("step_time"); go("gender", v); }}>
              이 시간이야
            </button>
            <button type="button" className={ghost} onClick={() => { const v = { ...values, timeUnknown: true }; setValues(v); trackIntakeStep("step_time"); go("gender", v); }}>
              몰라
            </button>
          </>
        ) : null}
        {step === "name" ? (
          <button
            type="button"
            className={primary}
            style={{ background: accent }}
            onClick={() => {
              if (!values.name.trim()) return setNotice("뭐라고 부를지 알려 줘.");
              if (!canPassName(values)) return setNotice("필수 동의 두 개에 체크해 줘.");
              trackIntakeStep("step_name");
              go("question");
            }}
          >
            다음
          </button>
        ) : null}
        {step === "question" ? (
          <>
            <button type="button" className={primary} style={{ background: accent }} disabled={!values.question.trim()} onClick={() => finish(values)}>
              이걸로 볼래
            </button>
            <button type="button" className={ghost} onClick={() => finish({ ...values, question: "" })}>
              건너뛰고 내 사주 보기
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
