"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { drawWallpaperMonth, wallpaperFileName, type WallpaperMonth } from "@/lib/calendar/draw";
import { buildZip } from "@/lib/calendar/zip";
import { useInAppGuide } from "./InAppGuide";

type Props = { year: number; months: { month: number; days: WallpaperMonth["days"] }[] };

const FONT = "'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif";

/**
 * 리포트 화면의 "배경화면 달력" 칸: 12장을 폰 브라우저에서 바로 그려(메일 첨부와 같은 그리기 함수) 미리보기·저장한다.
 * 그림은 이 화면을 열 때마다 새로 그리고 서버에 저장하지 않는다.
 */
export function WallpaperCalendar({ year, months: monthsProp }: Props) {
  // 화면이 상태를 다시 받아도(같은 내용이면) 다시 그리지 않게 내용으로 비교한다
  const json = JSON.stringify(monthsProp);
  const months = useMemo(() => JSON.parse(json) as Props["months"], [json]);
  const [urls, setUrls] = useState<(string | null)[]>(() => months.map(() => null));
  const [open, setOpen] = useState<number | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const made = useRef<string[]>([]);
  /** 한 번에 받기(공유 창)에 넘길 원본 그림 */
  const blobs = useRef<(Blob | null)[]>([]);
  // 앱 안 브라우저(인스타 등)는 그림 내려받기·공유 창이 아무 반응이 없다(2026-12-24) → 크롬·사파리로 열기 안내
  const inApp = useInAppGuide();

  useEffect(() => {
    let alive = true;
    (async () => {
      await document.fonts?.ready;
      const canvas = document.createElement("canvas");
      for (let i = 0; i < months.length; i++) {
        if (!alive) return;
        drawWallpaperMonth(canvas, { year, month: months[i].month, days: months[i].days }, FONT);
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
        if (!alive || !blob) return;
        const url = URL.createObjectURL(blob);
        made.current.push(url);
        blobs.current[i] = blob;
        setUrls((u) => u.map((x, j) => (j === i ? url : x)));
        await new Promise((r) => setTimeout(r, 0));
      }
    })();
    return () => {
      alive = false;
      for (const u of made.current) URL.revokeObjectURL(u);
      made.current = [];
      blobs.current = [];
    };
  }, [year, months]);

  const save = (i: number) => {
    const url = urls[i];
    if (!url) return;
    if (inApp.kind) return inApp.ask({ what: "배경화면 이미지" });
    const a = document.createElement("a");
    a.href = url;
    a.download = wallpaperFileName(year, months[i].month);
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  /**
   * 12장 모두 받기: 폰은 공유 창에 12장을 한꺼번에 넘긴다(아이폰 "이미지 12개 저장" → 사진 앱).
   * 공유 창에 파일을 넘길 수 없는 브라우저(PC·앱 안 브라우저 등)는 12장을 ZIP 한 파일로 묶어 한 번만 내려받는다
   * (한 장씩 12번 내려받으면 "다운로드하시겠습니까?" 창이 12번 뜬다).
   */
  const saveAll = async () => {
    if (savingAll) return;
    const all = blobs.current.every(Boolean) && blobs.current.length === months.length ? (blobs.current as Blob[]) : null;
    if (!all) return;
    if (inApp.kind) return inApp.ask({ what: "배경화면 12장" });
    setSavingAll(true);
    try {
      const files = all.map((b, i) => new File([b], wallpaperFileName(year, months[i].month), { type: "image/jpeg" }));
      if (typeof navigator.share === "function" && navigator.canShare?.({ files })) {
        try {
          await navigator.share({ files });
          return;
        } catch (err) {
          // 사용자가 공유 창을 닫은 것이면 그대로 끝낸다. 그 밖의 실패만 ZIP으로 넘어간다
          if (err instanceof DOMException && err.name === "AbortError") return;
        }
      }
      const entries = await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
      const zip = buildZip(entries);
      const url = URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer], { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `혜안아씨_${year}_배경화면_12장.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } finally {
      setSavingAll(false);
    }
  };

  const ready = urls.every(Boolean);
  return (
    <section className="mx-auto mt-2 mb-4 max-w-[340px] text-left" data-wallpaper-calendar>
      <p className="text-center text-[15px] font-semibold text-[#F5F0E8]">{year} 배경화면 달력</p>
      <p className="mt-1 text-center text-[12px] leading-relaxed text-white/55">
        달마다 연애·재물·일·공부가 잘 풀리는 날 네 개와 조심할 날 하나를 표시했어. 눌러서 크게 보고 저장해.
      </p>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {months.map((m, i) => (
          <button key={m.month} type="button" onClick={() => setOpen(i)} className="overflow-hidden rounded-lg border border-white/10 bg-white/5" aria-label={`${m.month}월 배경화면 크게 보기`}>
            {urls[i] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls[i]!} alt={`${m.month}월 배경화면`} className="block aspect-[1170/2532] w-full object-cover" />
            ) : (
              <div className="aspect-[1170/2532] w-full animate-pulse bg-white/10" />
            )}
            <span className="block py-1 text-center text-[11px] text-white/70">{m.month}월</span>
          </button>
        ))}
      </div>
      <div className="mt-3 text-center">
        <button type="button" onClick={saveAll} disabled={!ready || savingAll} className="rd-btn disabled:opacity-50" data-testid="wallpaper-save-all">
          {savingAll ? "저장하는 중…" : "12장 모두 받기"}
        </button>
      </div>

      {open !== null ? (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4" role="dialog" aria-modal="true" aria-label={`${months[open].month}월 배경화면`} onClick={() => setOpen(null)}>
          {urls[open] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={urls[open]!} alt={`${months[open].month}월 배경화면`} className="max-h-[74dvh] w-auto rounded-xl" onClick={(e) => e.stopPropagation()} />
          ) : null}
          <p className="mt-3 text-center text-[12px] text-white/70">아이폰은 그림을 길게 눌러 &lsquo;사진 앱에 저장&rsquo;을 누르면 바로 배경화면으로 쓸 수 있어.</p>
          <div className="mt-3 flex gap-2" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => save(open)} className="rounded-full bg-[#C9A35B] px-5 py-2 text-[14px] font-semibold text-[#2B1E3F]">
              이미지 저장
            </button>
            <button type="button" onClick={() => setOpen(null)} className="rounded-full border border-white/30 px-5 py-2 text-[14px] text-white/80">
              닫기
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
