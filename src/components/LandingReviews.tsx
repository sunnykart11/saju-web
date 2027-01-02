"use client";

import { useEffect, useState } from "react";
import { SEED_REVIEWS } from "@/config/seed-reviews";

type PublicReview = { name: string; rating: number; text: string; month: string };

/** 첫 화면 '먼저 받아 본 사람들': 본인이 동의한 후기(최근 6개, 운영자가 숨긴 것은 빼고)를 가로로 왼쪽으로 흘린다(누르고 있는 동안만 멈춤). 없으면 칸을 그리지 않는다 */
export function LandingReviews({ accent, className = "mt-12", title = "먼저 받아 본 사람들" }: { accent: string; className?: string; title?: string | null }) {
  // 늘 있는 후기로 먼저 그리고(아래 버튼이 늦게 밀려 내려가지 않게), 손님이 남긴 후기를 받아 오면 바꾼다
  const [reviews, setReviews] = useState<PublicReview[]>(() => [...SEED_REVIEWS]);
  /** 손가락(또는 마우스)으로 누르고 있는 동안만 멈춘다 */
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/reviews")
      .then((r) => (r.ok ? r.json() : { reviews: [] }))
      .then((d: { reviews: PublicReview[] }) => {
        if (alive && Array.isArray(d.reviews) && d.reviews.length) setReviews(d.reviews);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!reviews.length) return null;
  // 같은 목록을 두 번 이어 붙여 끊김 없이 흐르게 한다(두 번째 묶음은 읽어 주는 도구에서 숨긴다). 카드 하나당 약 7초
  const loop = [...reviews, ...reviews];
  const pause = () => setPaused(true);
  const resume = () => setPaused(false);
  return (
    <section className={`${className}`} data-testid="landing-reviews">
      {title ? <h2 className="px-5 font-serif text-[16px] font-semibold">{title}</h2> : null}
      <div
        className={`${title ? "mt-3 " : ""}overflow-hidden motion-reduce:overflow-x-auto`}
        onTouchStart={pause}
        onTouchEnd={resume}
        onTouchCancel={resume}
        onPointerDown={pause}
        onPointerUp={resume}
        onPointerCancel={resume}
        onPointerLeave={resume}
      >
        <ul className="review-marquee flex w-max gap-2.5 px-5" data-paused={paused} style={{ ["--marquee-duration" as string]: `${reviews.length * 7}s` }}>
          {loop.map((r, i) => (
            <li key={i} aria-hidden={i >= reviews.length} className="w-[260px] shrink-0 rounded-2xl px-4 py-3.5" style={{ background: "rgba(255,255,255,0.06)" }}>
              <div className="flex items-center gap-2 text-[12px] text-white/55">
                <span style={{ color: accent }} aria-label={`별점 ${r.rating}점`}>
                  {"★".repeat(r.rating)}
                  <span className="text-white/20">{"★".repeat(5 - r.rating)}</span>
                </span>
                <span>{r.name}</span>
                <span className="ml-auto">{r.month}</span>
              </div>
              {/* 3줄까지만 보이고 나머지는 "…"(2026-12-22: 긴 후기 하나가 카드 높이를 다 키웠다) */}
              <p className="mt-1.5 line-clamp-3 text-[14px] leading-relaxed whitespace-pre-line text-white/85">{r.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
