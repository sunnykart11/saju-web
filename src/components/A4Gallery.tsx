"use client";

import manifest from "@/config/a4-pages.json";

/** 결제 직전 "총 N쪽 리포트" — A4 쪽 썸네일을 아래로 스크롤하며 본다. 앞 몇 쪽만 선명, 나머지는 이미지에 흐림이 구워져 있다 */
export function A4Gallery({ accent }: { accent: string }) {
  const { pages, clear, width, height } = manifest;
  return (
    <section className="mt-10">
      <div className="px-5">
        <h2 className="font-serif text-[16px] font-semibold">총 {pages}쪽 리포트</h2>
        <p className="mt-1 text-[12px] text-white/55">A4 한 권으로 받아. 아래로 내려가며 봐. 표지·목차와 첫 장은 미리 볼 수 있어.</p>
      </div>
      <ul
        className="mx-auto mt-3 flex max-w-[360px] flex-col gap-4 px-5 pb-2"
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
              className="h-auto w-full rounded-md shadow-lg ring-1 ring-white/10"
            />
            <span
              className="absolute right-1.5 bottom-1.5 rounded-full bg-black/55 px-2 py-0.5 text-[10px]"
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
