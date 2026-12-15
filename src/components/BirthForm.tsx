"use client";

import { useMemo, useState, type FormEvent } from "react";
import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import {
  CONCERNS,
  HOUR_OPTIONS,
  MINUTE_OPTIONS,
  type BirthFormValues,
  type Concern,
} from "@/lib/birth";
import { PROFILE_IMAGE } from "@/config/profile";
import { trackFormStart, trackFormSubmit } from "@/lib/analytics-events";
import { asksLoveStatus, JOB_LABEL, LOVE_LABEL, type JobStatus, type LoveStatus } from "@/lib/saju/marital";

type Props = {
  product: Product;
  character: Character;
  productTitle: string;
  initial?: Partial<BirthFormValues>;
  onSubmit: (values: BirthFormValues) => void;
  onBack: () => void;
};

/** 출생 연도 선택 범위(상품 연도와 무관). */
const BIRTH_YEARS = Array.from({ length: 2100 - 1920 + 1 }, (_, i) => 2100 - i);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

const defaultValues: BirthFormValues = {
  name: "",
  gender: "F",
  calendar: "solar",
  year: 1995,
  month: 1,
  day: 1,
  isLeapMonth: false,
  hour: 12,
  minute: 0,
  timeUnknown: false,
  maritalStatus: "unknown",
  children: "unknown",
  loveStatus: "unknown",
  jobStatus: "unknown",
  concern: "방향",
  question: "",
  agreeAge: false,
  agreePrivacy: false,
};

export function BirthForm({ product, character, productTitle, initial, onSubmit, onBack }: Props) {
  const [values, setValues] = useState<BirthFormValues>({ ...defaultValues, ...initial });
  const [error, setError] = useState<string | null>(null);
  const { theme } = product;

  const canSubmit = useMemo(() => {
    return (
      values.name.trim().length > 0 &&
      Boolean(values.concern) &&
      values.agreeAge &&
      values.agreePrivacy
    );
  }, [values]);

  function patch<K extends keyof BirthFormValues>(key: K, value: BirthFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!values.name.trim()) {
      setError("이름을 알려줘.");
      return;
    }
    if (!values.agreeAge || !values.agreePrivacy) {
      setError("동의가 필요해.");
      return;
    }
    setError(null);
    trackFormSubmit();
    onSubmit({
      ...values,
      name: values.name.trim(),
      question: values.question.trim().slice(0, 100),
    });
  }

  const fieldClass =
    "w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-[14px] text-white outline-none placeholder:text-white/35 focus:border-[var(--accent)]";
  const labelClass = "mb-1.5 block text-[12px] text-white/60";
  const chipBase =
    "rounded-full border px-3 py-1.5 text-[13px] transition active:scale-[0.98]";

  return (
    <div className="flex min-h-dvh flex-col px-5 pt-5 pb-10" style={{ color: "#F5F0E8" }}>
      <header className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="text-[13px] text-white/55"
          aria-label="뒤로"
        >
          ←
        </button>
        <p className="flex-1 text-center text-[11px] tracking-wide text-white/55">{productTitle}</p>
        <span className="w-4" />
      </header>

      <div className="mt-5 flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- 정적 얼굴 이미지 */}
        <img
          src={PROFILE_IMAGE}
          alt={character.name}
          width={48}
          height={48}
          className="h-12 w-12 shrink-0 rounded-full object-cover ring-2"
          style={{ ["--tw-ring-color" as string]: `${theme.accent}99` }}
        />
        <p
          className="rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-[14px] leading-relaxed"
          style={{ background: "rgba(255,255,255,0.08)" }}
        >
          이름이랑 태어난 날만 알려줘. 나머지는 내가 볼게.
        </p>
      </div>

      <form className="mt-6 space-y-5" onSubmit={handleSubmit} onFocus={trackFormStart}>
        <div>
          <label className={labelClass} htmlFor="name">
            이름 (닉네임 가능)
          </label>
          <input
            id="name"
            className={fieldClass}
            value={values.name}
            onChange={(e) => patch("name", e.target.value)}
            maxLength={20}
            autoComplete="nickname"
            required
          />
        </div>

        <div>
          <p className={labelClass}>성별</p>
          <div className="flex gap-2">
            {(
              [
                ["F", "여"],
                ["M", "남"],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                className={`${chipBase} flex-1 ${
                  values.gender === code ? "border-transparent text-[#2B1E3F]" : "border-white/20 text-white/80"
                }`}
                style={values.gender === code ? { background: theme.accent } : undefined}
                onClick={() => patch("gender", code)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <p className={labelClass + " mb-0"}>생년월일</p>
            <div className="flex gap-1 text-[12px]">
              {(
                [
                  ["solar", "양력"],
                  ["lunar", "음력"],
                ] as const
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  className={`rounded-full px-2.5 py-1 ${
                    values.calendar === code ? "text-[#2B1E3F]" : "text-white/55"
                  }`}
                  style={values.calendar === code ? { background: theme.accent } : undefined}
                  onClick={() => patch("calendar", code)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select
              className={fieldClass}
              value={values.year}
              onChange={(e) => patch("year", Number(e.target.value))}
              aria-label="출생 연도"
            >
              {BIRTH_YEARS.map((y) => (
                <option key={y} value={y} className="text-black">
                  {y}년
                </option>
              ))}
            </select>
            <select
              className={fieldClass}
              value={values.month}
              onChange={(e) => patch("month", Number(e.target.value))}
              aria-label="출생 월"
            >
              {MONTHS.map((m) => (
                <option key={m} value={m} className="text-black">
                  {m}월
                </option>
              ))}
            </select>
            <select
              className={fieldClass}
              value={values.day}
              onChange={(e) => patch("day", Number(e.target.value))}
              aria-label="출생 일"
            >
              {DAYS.map((d) => (
                <option key={d} value={d} className="text-black">
                  {d}일
                </option>
              ))}
            </select>
          </div>
          {values.calendar === "lunar" && (
            <label className="mt-2 flex items-center gap-2 text-[13px] text-white/70">
              <input
                type="checkbox"
                checked={values.isLeapMonth}
                onChange={(e) => patch("isLeapMonth", e.target.checked)}
              />
              윤달
            </label>
          )}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className={labelClass + " mb-0"}>태어난 시간</p>
            <label className="flex items-center gap-1.5 text-[12px] text-white/70">
              <input
                type="checkbox"
                checked={values.timeUnknown}
                onChange={(e) => patch("timeUnknown", e.target.checked)}
              />
              모름
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              id="birthHour"
              className={`${fieldClass} disabled:cursor-not-allowed disabled:opacity-40`}
              value={values.hour}
              disabled={values.timeUnknown}
              onChange={(e) => patch("hour", Number(e.target.value))}
              aria-label="시"
            >
              {HOUR_OPTIONS.map((h) => (
                <option key={h} value={h} className="text-black">
                  {String(h).padStart(2, "0")}시
                </option>
              ))}
            </select>
            <select
              id="birthMinute"
              className={`${fieldClass} disabled:cursor-not-allowed disabled:opacity-40`}
              value={values.minute}
              disabled={values.timeUnknown}
              onChange={(e) => patch("minute", Number(e.target.value))}
              aria-label="분"
            >
              {MINUTE_OPTIONS.map((m) => (
                <option key={m} value={m} className="text-black">
                  {String(m).padStart(2, "0")}분
                </option>
              ))}
            </select>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-white/45">
            정확한 시간을 모르면 &apos;모름&apos;을 눌러. 시간 없이도 볼 수 있어.
          </p>
        </div>

        <div>
          <p className={labelClass}>결혼 여부 (선택)</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["single", "미혼"],
                ["married", "기혼"],
                ["divorced", "이혼"],
                ["widowed", "사별"],
                ["unknown", "선택 안 함"],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                className={`${chipBase} ${
                  values.maritalStatus === code
                    ? "border-transparent text-[#2B1E3F]"
                    : "border-white/20 text-white/80"
                }`}
                style={values.maritalStatus === code ? { background: theme.accent } : undefined}
                onClick={() => patch("maritalStatus", code)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className={labelClass}>자녀가 있나요? (선택)</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["yes", "있음"],
                ["no", "없음"],
                ["unknown", "말하지 않을래"],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                className={`${chipBase} ${
                  values.children === code
                    ? "border-transparent text-[#2B1E3F]"
                    : "border-white/20 text-white/80"
                }`}
                style={values.children === code ? { background: theme.accent } : undefined}
                onClick={() => patch("children", code)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {asksLoveStatus(values.maritalStatus) && (
          <div>
            <p className={labelClass}>연애 상태 (선택)</p>
            <div className="flex flex-wrap gap-2">
              {(Object.entries(LOVE_LABEL) as [LoveStatus, string][]).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  className={`${chipBase} ${
                    values.loveStatus === code
                      ? "border-transparent text-[#2B1E3F]"
                      : "border-white/20 text-white/80"
                  }`}
                  style={values.loveStatus === code ? { background: theme.accent } : undefined}
                  onClick={() => patch("loveStatus", code)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className={labelClass}>지금 하는 일 (선택)</p>
          <div className="flex flex-wrap gap-2">
            {(Object.entries(JOB_LABEL) as [JobStatus, string][]).map(([code, label]) => (
              <button
                key={code}
                type="button"
                className={`${chipBase} ${
                  values.jobStatus === code
                    ? "border-transparent text-[#2B1E3F]"
                    : "border-white/20 text-white/80"
                }`}
                style={values.jobStatus === code ? { background: theme.accent } : undefined}
                onClick={() => patch("jobStatus", code)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className={labelClass}>요즘 가장 큰 고민</p>
          <div className="flex flex-wrap gap-2">
            {CONCERNS.map((c) => (
              <button
                key={c}
                type="button"
                className={`${chipBase} ${
                  values.concern === c
                    ? "border-transparent text-[#2B1E3F]"
                    : "border-white/20 text-white/80"
                }`}
                style={values.concern === c ? { background: theme.accent } : undefined}
                onClick={() => patch("concern", c as Concern)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className={labelClass} htmlFor="question">
            아씨에게 묻고 싶은 한 가지 (선택)
          </label>
          <textarea
            id="question"
            className={`${fieldClass} min-h-[88px] resize-none`}
            value={values.question}
            onChange={(e) => patch("question", e.target.value.slice(0, 100))}
            maxLength={100}
            placeholder="예: 지금 회사 계속 다녀도 될까?"
          />
          <p className="mt-1 text-right text-[11px] text-white/40">{values.question.length}/100</p>
        </div>

        <div className="space-y-2.5 rounded-2xl bg-white/5 px-3.5 py-3">
          <label className="flex items-start gap-2.5 text-[13px] leading-snug text-white/75">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={values.agreeAge}
              onChange={(e) => patch("agreeAge", e.target.checked)}
            />
            <span>만 14세 이상입니다 (필수)</span>
          </label>
          <label className="flex items-start gap-2.5 text-[13px] leading-snug text-white/75">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={values.agreePrivacy}
              onChange={(e) => patch("agreePrivacy", e.target.checked)}
            />
            <span>
              개인정보 수집·이용 및 국외 이전에 동의합니다 (필수)
              {/* 약관 링크는 추후 연결 */}
            </span>
          </label>
        </div>

        {error && <p className="text-center text-[13px] text-red-300">{error}</p>}

        <button
          type="submit"
          disabled={!canSubmit}
          className="w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F] transition enabled:active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
          style={{ background: theme.accent }}
        >
          아씨, 내 팔자 좀 봐줘
        </button>
        <p className="text-center text-[11.5px] leading-relaxed text-white/50" data-testid="ai-notice">
          결제 후 리포트를 만들 때 입력하신 정보가 AI 서비스(미국)로 전송돼요. 결제 전 미리보기는 AI로 보내지 않아요.{" "}
          <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">자세히 보기</a>
        </p>
      </form>
    </div>
  );
}
