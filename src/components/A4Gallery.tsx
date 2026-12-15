"use client";

import manifest from "@/config/a4-pages.json";

/** 결제 직전 "총 N쪽 리포트" — A4 쪽 썸네일을 3열 격자로 본다. 앞 몇 쪽만 선명, 나머지는 이미지에 흐림이 구워져 있다 */
export function A4Gallery({ accent, className = "mt-10" }: { accent: string; className?: string }) {
  const { pages, clear, width, height } = manifest;
  return (
    <section className={className}>
      <div className="px-5">
        <h2 className="font-serif text-[16px] font-semibold">총 {pages}쪽 리포트</h2>
        <p className="mt-1 text-[12px] text-white/55">네가 받게 될 PDF 리포트는 이런 모습이야. 안에 든 풀이는 다른 사람 예시고, 네 건 결제하면 바로 써줄게.</p>
      </div>
      <ul
        className="mx-auto mt-3 grid max-w-[360px] grid-cols-3 gap-2 px-5 pb-2"
        aria-label="리포트 쪽 미리보기"
      >
        {Array.from({ length: pages }, (_, i) => (
          <li key={i} className="relative w-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- 정적 썸네일 */}
            <img
              src={`/a4/page-${String(i + 1).padStart(2, "0")}.jpg`}
              alt={`${i + 1}쪽${i >= clear ? " (본문은 결제 후)" : ""}`}
              width={width}
              height={height}
              loading="lazy"
              className="h-auto w-full rounded-[4px] shadow-md ring-1 ring-white/10"
            />
            <span
              className="absolute right-1 bottom-1 rounded-full bg-black/60 px-1.5 py-px text-[9px] leading-tight"
              style={{ color: i >= clear ? accent : "#fff" }}
            >
              {i + 1}/{pages}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
