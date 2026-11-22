"use client";

import { useState } from "react";
import { SAMPLE_REPORT_IMAGES, type SampleImage } from "@/config/samples";

type LoadState = "pending" | "ok" | "fail";

type Props = {
  accent: string;
};

function Probe({
  item,
  onOk,
  onFail,
}: {
  item: SampleImage;
  onOk: (src: string) => void;
  onFail: (src: string) => void;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 파일 존재 여부만 확인
    <img
      src={item.src}
      alt=""
      className="pointer-events-none absolute h-0 w-0 opacity-0"
      aria-hidden
      onLoad={() => onOk(item.src)}
      onError={() => onFail(item.src)}
    />
  );
}

/**
 * S5 포함 내역 위 샘플 리포트.
 * samples.ts 목록이 비거나, 등록된 파일이 전부 로드 실패하면 영역 전체를 숨긴다.
 * 깨진 아이콘·빈 칸은 보여 주지 않는다(로드 성공한 것만 가로 스크롤).
 */
export function SampleReportPreview({ accent }: Props) {
  const list = SAMPLE_REPORT_IMAGES;
  const [status, setStatus] = useState<Record<string, LoadState>>(() =>
    Object.fromEntries(list.map((item) => [item.src, "pending" as LoadState])),
  );

  if (list.length === 0) return null;

  const markOk = (src: string) =>
    setStatus((prev) => (prev[src] === "ok" ? prev : { ...prev, [src]: "ok" }));
  const markFail = (src: string) =>
    setStatus((prev) => (prev[src] === "fail" ? prev : { ...prev, [src]: "fail" }));

  const okItems = list.filter((item) => status[item.src] === "ok");
  const pendingItems = list.filter(
    (item) => status[item.src] !== "ok" && status[item.src] !== "fail",
  );
  const allSettled = pendingItems.length === 0;

  if (allSettled && okItems.length === 0) return null;

  return (
    <>
      {pendingItems.map((item) => (
        <Probe key={`probe-${item.src}`} item={item} onOk={markOk} onFail={markFail} />
      ))}

      {okItems.length > 0 ? (
        <section className="mt-8 px-5" aria-label="샘플 리포트 미리보기">
          <h2 className="font-serif text-[16px] font-semibold">샘플 리포트 미리보기</h2>
          <div className="-mx-5 mt-3 flex gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:thin]">
            {okItems.map((item) => (
              <div
                key={item.src}
                className="relative h-[200px] w-[140px] shrink-0 overflow-hidden rounded-xl"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- 정적 샘플 경로 */}
                <img
                  src={item.src}
                  alt={item.alt}
                  width={140}
                  height={200}
                  className="h-full w-full object-cover"
                />
                <span
                  className="absolute top-2 left-2 max-w-[7.5rem] rounded px-1.5 py-0.5 text-[9px] leading-tight font-medium"
                  style={{ background: "rgba(0,0,0,0.55)", color: accent }}
                >
                  가상 인물로 만든 샘플이야
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
