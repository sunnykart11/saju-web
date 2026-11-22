"use client";

import type { ReactNode } from "react";
import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import type { PreviewResult } from "@/lib/saju/preview";
import { HyeanAvatar } from "./HyeanAvatar";

const ELEMENT_META = [
  { key: "wood" as const, label: "목", color: "#3D8B6E" },
  { key: "fire" as const, label: "화", color: "#C45C4A" },
  { key: "earth" as const, label: "토", color: "#C4A35A" },
  { key: "metal" as const, label: "금", color: "#B8B0A4" },
  { key: "water" as const, label: "수", color: "#4A6FA5" },
];

const EL_COLOR: Record<string, string> = {
  목: "#3D8B6E",
  화: "#C45C4A",
  토: "#C4A35A",
  금: "#B8B0A4",
  수: "#4A6FA5",
};

type Props = {
  product: Product;
  character: Character;
  productTitle: string;
  preview: PreviewResult;
  onContinue: () => void;
};

function PillarCell({
  label,
  stem,
  branch,
  stemEl,
  branchEl,
  unknown,
}: {
  label: string;
  stem: string;
  branch: string;
  stemEl: string;
  branchEl: string;
  unknown?: boolean;
}) {
  if (unknown) {
    return (
      <div className="flex flex-1 flex-col items-center gap-1">
        <span className="text-[11px] text-white/45">{label}</span>
        <div
          className="flex h-16 w-full flex-col items-center justify-center rounded-lg text-[22px] font-serif"
          style={{ background: "rgba(255,255,255,0.06)" }}
        >
          ?
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col items-center gap-1">
      <span className="text-[11px] text-white/45">{label}</span>
      <div
        className="flex w-full flex-col overflow-hidden rounded-lg text-center font-serif text-[20px] leading-none"
        style={{ background: "rgba(255,255,255,0.06)" }}
      >
        <span className="py-2.5" style={{ color: EL_COLOR[stemEl] ?? "#F5F0E8" }}>
          {stem}
        </span>
        <span
          className="border-t border-white/10 py-2.5"
          style={{ color: EL_COLOR[branchEl] ?? "#F5F0E8" }}
        >
          {branch}
        </span>
      </div>
    </div>
  );
}

function LockIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden className="opacity-90">
      <path
        fill="currentColor"
        d="M6 1a2.5 2.5 0 0 0-2.5 2.5V5H3a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1H8.5V3.5A2.5 2.5 0 0 0 6 1Zm1.5 4h-3V3.5a1.5 1.5 0 1 1 3 0V5Z"
      />
    </svg>
  );
}

function LockBlock({
  teaser,
  blurLines,
  accent,
  children,
}: {
  teaser: string;
  blurLines: string[];
  accent: string;
  children?: ReactNode;
}) {
  return (
    <div
      className="relative overflow-hidden rounded-2xl px-4 py-4"
      style={{ background: "rgba(255,255,255,0.05)" }}
    >
      <p className="text-[13px] leading-relaxed text-white/80">{teaser}</p>
      {children}
      <div className="relative mt-3 select-none" aria-hidden>
        <div className="space-y-2 blur-[5px]">
          {blurLines.map((line) => (
            <p key={line} className="text-[12px] leading-relaxed text-white/50">
              {line}
            </p>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium"
            style={{ background: `${accent}33`, color: accent }}
          >
            <LockIcon />
            잠김
          </span>
        </div>
      </div>
    </div>
  );
}

export function Preview({ product, character, productTitle, preview, onContinue }: Props) {
  const { theme } = product;
  const { chart, open, locks } = preview;
  const { year, month, day, hour } = chart.pillars;
  const counts = ELEMENT_META.map((e) => chart.elementCount[e.key]);
  const maxCount = Math.max(...counts, 1);

  return (
    <div className="relative flex min-h-dvh flex-col pb-28" style={{ color: "#F5F0E8" }}>
      <header className="px-5 pt-5 text-center text-[11px] tracking-wide text-white/55">
        {productTitle}
      </header>

      <section className="px-5 pt-5">
        <div className="flex items-start gap-3">
          <HyeanAvatar pose="default" size={72} alt={character.name} />
          <div className="min-w-0 flex-1 space-y-2 pt-1">
            <p className="font-serif text-[15px] leading-relaxed" style={{ color: theme.accent }}>
              {open.concernLine}
            </p>
            <p className="text-[14px] leading-relaxed text-white/85">{open.hookLines[0]}</p>
            <p className="text-[14px] leading-relaxed text-white/85">{open.hookLines[1]}</p>
          </div>
        </div>
      </section>

      <section className="mt-8 px-5">
        <h2 className="font-serif text-[16px] font-semibold">네 사주팔자</h2>
        <div className="mt-3 flex gap-2">
          <PillarCell
            label="시주"
            stem={hour?.stem ?? ""}
            branch={hour?.branch ?? ""}
            stemEl={hour?.element[0] ?? ""}
            branchEl={hour?.element[1] ?? ""}
            unknown={!chart.birthTimeKnown || !hour}
          />
          <PillarCell
            label="일주"
            stem={day.stem}
            branch={day.branch}
            stemEl={day.element[0]}
            branchEl={day.element[1]}
          />
          <PillarCell
            label="월주"
            stem={month.stem}
            branch={month.branch}
            stemEl={month.element[0]}
            branchEl={month.element[1]}
          />
          <PillarCell
            label="년주"
            stem={year.stem}
            branch={year.branch}
            stemEl={year.element[0]}
            branchEl={year.element[1]}
          />
        </div>
        <p className="mt-2 text-center text-[12px] text-white/45">
          일주 {chart.ilju} · 일간 {chart.dayMaster.stem}({chart.dayMaster.element})
        </p>
      </section>

      <section className="mt-8 px-5">
        <h2 className="font-serif text-[16px] font-semibold">오행 분포</h2>
        <div className="mt-3 space-y-2">
          {ELEMENT_META.map((el) => {
            const n = chart.elementCount[el.key];
            return (
              <div key={el.key} className="flex items-center gap-3">
                <span className="w-6 text-[12px]" style={{ color: el.color }}>
                  {el.label}
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-[width]"
                    style={{ width: `${(n / maxCount) * 100}%`, background: el.color }}
                  />
                </div>
                <span className="w-4 text-right text-[12px] text-white/55">{n}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mt-8 px-5">
        <p className="text-[14px] leading-relaxed text-white/85">{open.pastHitLine}</p>
        <div
          className="mt-4 rounded-2xl px-4 py-5 text-center"
          style={{ background: "rgba(201,163,91,0.12)", border: `1px solid ${theme.accent}55` }}
        >
          <p className="font-serif text-[17px] font-semibold" style={{ color: theme.accent }}>
            {open.dday.label}
          </p>
          <p className="mt-2 text-[12px] text-white/50">무엇이 바뀌는지는 잠겨 있어.</p>
        </div>
      </section>

      <section className="mt-10 space-y-3 px-5">
        <h2 className="font-serif text-[16px] font-semibold">아직 잠긴 이야기</h2>

        <LockBlock teaser={locks.calendar.teaser} blurLines={locks.calendar.blurLines} accent={theme.accent}>
          <div className="mt-3 grid grid-cols-4 gap-1 blur-[3px]" aria-hidden>
            {Array.from({ length: 8 }, (_, i) => (
              <div
                key={i}
                className="flex h-8 items-center justify-center rounded-md text-[10px] text-white/40"
                style={{ background: "rgba(255,255,255,0.06)" }}
              >
                {i + 1}월
              </div>
            ))}
          </div>
        </LockBlock>

        <LockBlock teaser={locks.review.teaser} blurLines={locks.review.blurLines} accent={theme.accent} />

        <LockBlock teaser={locks.yearTheme.teaser} blurLines={locks.yearTheme.blurLines} accent={theme.accent} />

        <div
          className="relative overflow-hidden rounded-2xl px-4 py-4"
          style={{ background: "rgba(255,255,255,0.05)" }}
        >
          <p className="text-[13px] text-white/80">{locks.weaknesses.teaser}</p>
          <ol className="mt-3 space-y-2 text-[13px]">
            <li className="text-white/90">1. {open.weaknessTitle}</li>
            <li className="blur-[5px] select-none text-white/50" aria-hidden>
              2. {locks.weaknesses.blurLines[0]}
            </li>
            <li className="blur-[5px] select-none text-white/50" aria-hidden>
              3. {locks.weaknesses.blurLines[1]}
            </li>
          </ol>
          <div className="pointer-events-none absolute right-3 bottom-3" style={{ color: theme.accent }}>
            <LockIcon />
          </div>
        </div>

        <LockBlock teaser={locks.moneyLove.teaser} blurLines={locks.moneyLove.blurLines} accent={theme.accent} />

        {open.questionQuote && open.questionTeaser ? (
          <div
            className="rounded-2xl px-4 py-4"
            style={{ background: "rgba(255,255,255,0.05)" }}
          >
            <p className="text-[13px] leading-relaxed text-white/70">
              「{open.questionQuote}」
            </p>
            <p className="mt-2 text-[14px] leading-relaxed" style={{ color: theme.accent }}>
              {open.questionTeaser}
            </p>
            <div className="relative mt-3 select-none" aria-hidden>
              <p className="blur-[5px] text-[12px] text-white/50">{locks.moneyLove.blurLines[0]}</p>
              <div
                className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1 text-[12px]"
                style={{ color: theme.accent }}
              >
                <LockIcon />
                답은 잠김
              </div>
            </div>
          </div>
        ) : null}
      </section>

      <div
        className="fixed inset-x-0 bottom-0 z-20 flex justify-center"
        style={{ background: `linear-gradient(to top, ${theme.main} 70%, transparent)` }}
      >
        <div className="w-full max-w-[375px] px-5 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onContinue}
            className="w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F] transition active:scale-[0.99]"
            style={{ background: theme.accent }}
          >
            전체 풀이 구성 보기
          </button>
        </div>
      </div>
    </div>
  );
}
