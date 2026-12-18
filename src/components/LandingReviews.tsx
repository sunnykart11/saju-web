"use client";

import { useEffect, useState } from "react";

type PublicReview = { name: string; rating: number; text: string; month: string };

/** 첫 화면 '먼저 받아 본 사람들': 운영자가 노출로 바꾸고 본인이 동의한 후기(최근 6개). 없으면 칸을 그리지 않는다 */
export function LandingReviews({ accent, className = "mt-12" }: { accent: string; className?: string }) {
  const [reviews, setReviews] = useState<PublicReview[]>([]);

  useEffect(() => {
    let alive = true;
    fetch("/api/reviews")
      .then((r) => (r.ok ? r.json() : { reviews: [] }))
      .then((d: { reviews: PublicReview[] }) => {
        if (alive) setReviews(Array.isArray(d.reviews) ? d.reviews : []);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!reviews.length) return null;
  return (
    <section className={`${className} px-5`} data-testid="landing-reviews">
      <h2 className="font-serif text-[16px] font-semibold">먼저 받아 본 사람들</h2>
      <ul className="mt-3 space-y-2.5">
        {reviews.map((r, i) => (
          <li key={i} className="rounded-2xl px-4 py-3.5" style={{ background: "rgba(255,255,255,0.06)" }}>
            <div className="flex items-center gap-2 text-[12px] text-white/55">
              <span style={{ color: accent }} aria-label={`별점 ${r.rating}점`}>
                {"★".repeat(r.rating)}
                <span className="text-white/20">{"★".repeat(5 - r.rating)}</span>
              </span>
              <span>{r.name}</span>
              <span className="ml-auto">{r.month}</span>
            </div>
            <p className="mt-1.5 text-[14px] leading-relaxed whitespace-pre-line text-white/85">{r.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
