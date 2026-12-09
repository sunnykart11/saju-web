"use client";

import { useEffect, useRef, useState } from "react";
import { formatProductTitle, getProduct } from "@/config/products";
import { CalendarAdd, ReportDocument } from "@/components/report/ReportDocument";
import { WallpaperCalendar } from "@/components/report/WallpaperCalendar";
import type { LuckyCalendar } from "@/lib/saju/lucky-days";
import { installReportDocBehavior } from "@/components/report/report-doc-behavior";
import { HyeanVideo } from "./HyeanVideo";
import { LetterVideo } from "./LetterVideo";
import { WaitingBubble } from "./WaitingBubble";
import { waitingLines, type ElementKey } from "@/config/waiting-lines";
import {
  createReportPoller,
  isReportTerminal,
  REPORT_POLL_MS,
} from "@/lib/report-poll";

const STORAGE_PREFIX = "saju-web:report:";
const STORAGE_DAYS = 7;

export type ReportPollResponse = {
  orderId: string;
  status: string;
  /** 발송 전(마지막 관문·수동 승인 중)에는 본문이 비어 온다 */
  withheld?: boolean;
  reportStatus: string;
  yearRoles: { review: number; main: number };
  completedJobs: number;
  totalJobs: number;
  tocReadyCount?: number;
  tocTotal?: number;
  /** 결제 전 화면에 보인 첫마디(문장 은행 본문 + 다리). 작성 중에도 온다 */
  firstWords?: { hook: string; sentences: string[]; bridge: string } | null;
  /** 운세 달력(.ics) — 발송이 끝난 주문에만 */
  calendar?: { fileName: string; ics: string } | null;
  /** 배경화면 달력(좋은 날·조심할 날) — 본문이 열릴 때만 */
  wallpaper?: LuckyCalendar | null;
  core: {
    oneLine: string;
    keywords: string[];
    months: { ym: string; score: number; tag: string }[];
  } | null;
  chart: {
    pillars: {
      year: { stem: string; branch: string; element: [string, string] };
      month: { stem: string; branch: string; element: [string, string] };
      day: { stem: string; branch: string; element: [string, string] };
      hour: { stem: string; branch: string; element: [string, string] } | null;
    };
    elementCount: Record<string, number>;
    ilju: string;
    dayMaster: { stem: string; element: string };
    daewoon: { startAge: number; startYear: number; stem: string; branch: string }[];
    birthTimeKnown: boolean;
    /** 이름 + 입력한 생년월일시·성별 */
    profile?: { name: string; line: string };
  } | null;
  sections: Record<string, string>;
  toc: { id: string; title: string; ready: boolean }[];
  /** dev 전용: 생성 시각·모델 */
  generation?: { startedAt: string | null; completedAt: string | null; durationMs: number | null; model: string | null } | null;
  usage?: { totalInputTokens: number; totalOutputTokens: number; estimatedUsd: number; callCount?: number };
  createdAt: string;
  sentAt: string | null;
  failReason?: string | null;
};

type Props = {
  orderId: string;
  viewToken: string;
  showTimings?: boolean;
  /** /dev/report 전용: failReason 등 기술 진단 표시 */
  showDevDiagnostics?: boolean;
};

function formatMs(ms: number | null | undefined): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function saveLocal(orderId: string, data: ReportPollResponse) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${orderId}`, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    /* ignore quota */
  }
}

function loadLocal(orderId: string): ReportPollResponse | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${orderId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; data: ReportPollResponse };
    if (Date.now() - parsed.savedAt > STORAGE_DAYS * 86_400_000) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export function ReportView({ orderId, viewToken, showTimings = false, showDevDiagnostics = false }: Props) {
  const [data, setData] = useState<ReportPollResponse | null>(() => loadLocal(orderId));
  const [error, setError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const started = useRef(0);
  // 문서가 나중에 그려져도 동작하도록 처음 한 번 문서 전체에 붙인다(요소는 누를 때 찾는다)
  useEffect(() => installReportDocBehavior(document), []);
  const clockRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    started.current = Date.now();
    const clearClock = () => {
      if (clockRef.current !== undefined) {
        clearInterval(clockRef.current);
        clockRef.current = undefined;
      }
    };
    clockRef.current = setInterval(() => {
      if (!alive) return;
      setElapsedSec(Math.floor((Date.now() - started.current) / 1000));
    }, 1000);

    const poller = createReportPoller({
      pollMs: REPORT_POLL_MS,
      fetchReport: async () => {
        const res = await fetch(`/api/report/${orderId}?t=${encodeURIComponent(viewToken)}`);
        if (!res.ok) throw new Error(`조회 실패 (${res.status})`);
        return (await res.json()) as ReportPollResponse;
      },
      onUpdate: (raw) => {
        if (!alive) return;
        const json = raw as ReportPollResponse;
        setData(json);
        setError(null);
        if (isReportTerminal(json)) {
          clearClock();
          setElapsedSec(Math.floor((Date.now() - started.current) / 1000));
          saveLocal(orderId, json);
        }
      },
      onError: (message) => {
        if (alive) setError(message);
      },
    });
    poller.start();
    // 언마운트·다른 페이지 이동 시 폴링·타이머 정리
    return () => {
      alive = false;
      poller.stop();
      clearClock();
    };
  }, [orderId, viewToken]);

  const terminal = data ? isReportTerminal(data) : false;
  const failed = data?.status === "failed" || data?.reportStatus === "failed";
  const tocAllReady = data?.tocTotal != null && data.tocTotal > 0 && (data.tocReadyCount ?? 0) >= data.tocTotal;
  const held = data?.status === "held";
  const done =
    data?.status === "sent" ||
    data?.reportStatus === "sent" ||
    (Boolean(data) && data!.totalJobs > 0 && data!.completedJobs >= data!.totalJobs && (data?.tocTotal == null || tocAllReady) && !data?.withheld && !failed);
  const late = !terminal && elapsedSec >= 900;
  const product = getProduct("lifetime");
  const docTitle = data && product ? formatProductTitle(product.title, data.yearRoles) : "혜안아씨의 신년운세 · 평생사주 총운";
  const progressPct = Math.min(100, ((data?.completedJobs ?? 0) / (data?.totalJobs || 4)) * 100);

  if (data?.status === "refunded") {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-[375px] flex-col items-center justify-center bg-[#1A1228] px-6 text-center text-[#F5F0E8]" data-refunded>
        <p className="text-xs tracking-wide text-[#C9A35B]">혜안아씨 리포트</p>
        <p className="mt-3 text-[15px] font-medium">환불된 주문이야.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[375px] flex-col bg-[#1A1228] text-[#F5F0E8]">
      <header className="sticky top-0 z-10 border-b border-white/10 bg-[#1A1228]/95 px-4 py-3 backdrop-blur">
        <p className="text-xs tracking-wide text-[#C9A35B]">혜안아씨 리포트</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="text-sm font-medium">
            {failed
              ? "리포트 생성을 끝내지 못했어. 문의가 필요하면 주문 번호를 알려줘."
              : held
                ? "꼼꼼히 확인하는 중이야. 늦어도 24시간 안에 메일로 보내 줄게."
                : done
                  ? "완성됐어"
                  : late
                    ? "조금 늦어지고 있어. 완성되면 바로 메일로 보낼게."
                    : "아씨가 네 리포트를 쓰는 중이야"}
          </p>
          {/* 소요 시간은 고객 화면에 보이지 않는다(dev 화면에서만) */}
          {(showTimings || showDevDiagnostics) && (
            <span className="shrink-0 text-xs text-white/50" aria-live="polite">
              {terminal ? `총 ${elapsedSec}s` : `${elapsedSec}s`}
            </span>
          )}
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-[#C9A35B] transition-all duration-500" style={{ width: `${done ? 100 : progressPct}%` }} />
        </div>
      </header>

      {error && <p className="px-4 py-2 text-sm text-red-300">{error}</p>}

      {!done && !failed && !late && !held && (
        <div className="flex flex-col items-center px-4 pt-5 pb-2 text-center" data-writing-video>
          {/* 영상은 그대로 반복하고, 말풍선 문구를 위에 얹는다(진행 표시는 영상 아래라 겹치지 않는다) */}
          <div className="relative w-full max-w-[320px]">
            <div className="flex justify-center">
              <HyeanVideo name="writing" mode="loop" background="#1A1228" feather alt="리포트를 쓰는 혜안아씨" className="h-auto w-[210px]" style={{ aspectRatio: "3 / 4" }} />
            </div>
            <WaitingBubble lines={waitingLines(data?.chart?.elementCount as Partial<Record<ElementKey, number>> | undefined)} />
          </div>
          <p className="mt-2 text-[13px] text-white/80" aria-live="polite">
            {data?.totalJobs ?? 4}단계 중 {data?.completedJobs ?? 0}단계 끝
          </p>
        </div>
      )}

      {/* 결제 직후: 결제 전 화면에 보인 첫마디를 바로 보여 준다. 나머지는 완성되면 열린다 */}
      {!done && !failed && data?.firstWords && (
        <section className="mx-4 mt-3 rounded-2xl bg-white/5 px-4 py-4 text-[14px] leading-[1.85]" data-first-words>
          <p className="mb-2 text-xs tracking-wide text-[#C9A35B]">혜안아씨의 첫마디</p>
          <p className="text-white/90">{data.firstWords.sentences.join(" ")}</p>
          <p className="mt-2 font-medium text-[#E9D08A]">{data.firstWords.bridge}</p>
          <p className="mt-3 text-[12px] text-white/50">이어지는 이야기와 나머지 장은 완성되면 열려.</p>
        </section>
      )}

      {failed && (
        <div className="border-b border-white/10 px-4 py-3 text-sm text-red-200/90">
          <p>리포트 생성을 끝내지 못했어. 문의가 필요하면 주문 번호를 알려줘.</p>
          {showDevDiagnostics && data?.failReason && <p className="mt-2 break-words text-xs text-red-200/70">원인: {data.failReason}</p>}
        </div>
      )}

      {showTimings && data && (
        <section className="border-b border-white/10 px-4 py-3 text-[11px] text-white/55">
          <p className="font-medium text-[#C9A35B]">생성 정보</p>
          <p className="mt-1">
            모델 {data.generation?.model ?? "—"} · 생성 {formatMs(data.generation?.durationMs)} · 진행 {data.completedJobs}/{data.totalJobs}
          </p>
          {data.usage && (
            <p className="mt-1">
              토큰 in {data.usage.totalInputTokens.toLocaleString("ko-KR")} · out {data.usage.totalOutputTokens.toLocaleString("ko-KR")} · 예상 ${data.usage.estimatedUsd.toFixed(4)}
              {data.usage.callCount != null ? ` · API ${data.usage.callCount}회` : ""} · 폴링 {REPORT_POLL_MS / 1000}s{terminal ? " · 폴링 종료" : ""}
            </p>
          )}
        </section>
      )}

      {data && (done || Object.keys(data.sections ?? {}).length > 0) && (
        <ReportDocument
          title={docTitle}
          chart={data.chart}
          core={data.core}
          mainYear={data.yearRoles.main}
          toc={data.toc}
          sections={data.sections}
          letterTop={<LetterVideo />}
          footer={
            done && !failed ? (
              <>
                {data.wallpaper ? <WallpaperCalendar year={data.wallpaper.year} months={data.wallpaper.months} /> : null}
                <p>이 화면은 메일로도 보냈어. 메일을 지우면 다시 볼 수 없으니 보관함에 넣어 둬.</p>
                {data.calendar ? <CalendarAdd fileName={data.calendar.fileName} ics={data.calendar.ics} /> : null}
              </>
            ) : null
          }
        />
      )}
    </div>
  );
}
