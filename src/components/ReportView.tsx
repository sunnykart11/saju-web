"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { estimateUsd } from "@/lib/ai/pricing";
import { stripSectionMarkers } from "@/lib/ai/section-split";
import { SECTION_JOBS } from "@/lib/ai/sections";
import { selectMainYearMonths } from "@/lib/saju/month-scores";
import {
  createReportPoller,
  isReportTerminal,
  REPORT_POLL_MS,
} from "@/lib/report-poll";

function jobIdForTocSection(sectionId: string): string | null {
  const job = SECTION_JOBS.find((j) => j.sectionIds.includes(sectionId));
  return job?.jobId ?? null;
}

const STORAGE_PREFIX = "saju-web:report:";
const STORAGE_DAYS = 7;

export type TimingRow = {
  id: string;
  label: string;
  durationMs: number | null;
  done: boolean;
  publishedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  waitMs: number | null;
  runMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  stopReason: string | null;
  styleIssues: { kind: string; match: string; line: number }[];
  styleRewrites?: { before: string; after: string }[];
  rawBody?: string | null;
  finalBody?: string | null;
  attempts?: number;
  charCount?: number | null;
  rawCharCount?: number | null;
  tokensPerChar?: number | null;
  contentBlockCounts?: Record<string, number>;
  continued?: boolean;
  progressStatus?: "pending" | "running" | "retrying" | "done" | "failed";
  lastReason?: string | null;
  lengthStatus?: "ok" | "over" | "under" | null;
};

function jobCostUsd(t: TimingRow): number | null {
  if (t.inputTokens == null && t.outputTokens == null) return null;
  const model = t.id === "core" ? "claude-haiku-5-5" : "claude-sonnet-5-5";
  return estimateUsd({
    model,
    inputTokens: t.inputTokens ?? 0,
    outputTokens: t.outputTokens ?? 0,
  });
}

export type ReportPollResponse = {
  orderId: string;
  status: string;
  reportStatus: string;
  yearRoles: { review: number; main: number };
  completedJobs: number;
  totalJobs: number;
  tocReadyCount?: number;
  tocTotal?: number;
  missingDisplay?: string[];
  sectionsPublishedAt: string | null;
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
  } | null;
  sections: Record<string, string>;
  toc: { id: string; title: string; ready: boolean }[];
  timings: TimingRow[];
  usage?: {
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCacheReadTokens?: number;
    totalCacheCreationTokens?: number;
    estimatedUsd: number;
    callCount?: number;
  };
  createdAt: string;
  sentAt: string | null;
  failReason?: string | null;
  /** dev 전용 리포트 전체 검사 */
  crossSectionRepeats?: { phrase: string; sectionIds: string[] }[];
  reportMonthConflicts?: {
    sectionId: string;
    issue: { kind: string; match: string; line: number };
  }[];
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

function formatClock(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("ko-KR", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function timingStatusLabel(t: TimingRow): string {
  if (t.done) return `실행 ${formatMs(t.runMs)}`;
  if (t.progressStatus === "failed") {
    return `실패${t.lastReason ? ` · ${t.lastReason}` : ""}`;
  }
  if (t.progressStatus === "retrying" || (t.attempts != null && t.attempts > 1 && !t.done)) {
    const n = t.attempts ?? 1;
    const reason = t.lastReason ? ` · ${t.lastReason}` : "";
    return `재시도 ${n}회${reason}`;
  }
  if (t.progressStatus === "running" || t.startedAt) return "실행 중";
  return "대기";
}

function saveLocal(orderId: string, data: ReportPollResponse) {
  try {
    localStorage.setItem(
      `${STORAGE_PREFIX}${orderId}`,
      JSON.stringify({ savedAt: Date.now(), data }),
    );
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

export function ReportView({
  orderId,
  viewToken,
  showTimings = false,
  showDevDiagnostics = false,
}: Props) {
  const [data, setData] = useState<ReportPollResponse | null>(() => loadLocal(orderId));
  const [error, setError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [reflectedAt, setReflectedAt] = useState<Record<string, string>>({});
  const [regenBusy, setRegenBusy] = useState<string | null>(null);
  const [reprocessBusy, setReprocessBusy] = useState<"postprocess" | "rewrite" | null>(null);
  const [regenMsg, setRegenMsg] = useState<string | null>(null);
  const [pollEpoch, setPollEpoch] = useState(0);
  const mainYearStars =
    data?.core && data.yearRoles ? selectMainYearMonths(data.core.months, data.yearRoles.main) : [];
  const started = useRef(0);
  const clockRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const reprocessAll = useCallback(
    async (mode: "postprocess" | "rewrite") => {
      if (!showDevDiagnostics) return;
      setReprocessBusy(mode);
      setRegenMsg(null);
      try {
        const res = await fetch("/api/dev/reprocess", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orderId, viewToken, mode }),
        });
        const json = (await res.json()) as {
          error?: string;
          updatedCount?: number;
          totalRewrites?: number;
        };
        if (!res.ok) {
          setRegenMsg(json.error ?? `reprocess failed (${res.status})`);
          return;
        }
        setRegenMsg(
          mode === "postprocess"
            ? `후처리만 다시 적용 완료 (${json.updatedCount ?? 0}장 · AI 0원)`
            : `후처리+교정 다시 적용 완료 (${json.updatedCount ?? 0}장 · 교정 ${json.totalRewrites ?? 0}문장 · Haiku)`,
        );
        setPollEpoch((n) => n + 1);
      } catch (e) {
        setRegenMsg(e instanceof Error ? e.message : "reprocess failed");
      } finally {
        setReprocessBusy(null);
      }
    },
    [orderId, viewToken, showDevDiagnostics],
  );

  const regenSection = useCallback(
    async (jobId: string) => {
      if (!showDevDiagnostics) return;
      setRegenBusy(jobId);
      setRegenMsg(null);
      try {
        const res = await fetch("/api/dev/regen-section", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orderId, jobId, viewToken }),
        });
        const json = (await res.json()) as { error?: string; sectionModel?: string };
        if (!res.ok) {
          setRegenMsg(json.error ?? `regen failed (${res.status})`);
          return;
        }
        setReflectedAt((prev) => {
          const next = { ...prev };
          delete next[jobId];
          return next;
        });
        setRegenMsg(`${jobId} 재생성 요청 · model=${json.sectionModel ?? "?"}`);
        setPollEpoch((n) => n + 1);
      } catch (e) {
        setRegenMsg(e instanceof Error ? e.message : "regen failed");
      } finally {
        setRegenBusy(null);
      }
    },
    [orderId, viewToken, showDevDiagnostics],
  );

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
        const nowIso = new Date().toISOString();
        setReflectedAt((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const t of json.timings ?? []) {
            if (t.done && !next[t.id]) {
              next[t.id] = nowIso;
              changed = true;
              console.log(
                "report reflected",
                t.id,
                "publishedAt",
                t.publishedAt,
                "startedAt",
                t.startedAt,
                "completedAt",
                t.completedAt,
                "reflectedAt",
                nowIso,
              );
            }
          }
          return changed ? next : prev;
        });
        setData(json);
        setError(null);
        if (isReportTerminal(json)) {
          const finalSec = Math.floor((Date.now() - started.current) / 1000);
          clearClock();
          setElapsedSec(finalSec);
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
  }, [orderId, viewToken, pollEpoch]);

  const terminal = data ? isReportTerminal(data) : false;
  const failed = data?.status === "failed" || data?.reportStatus === "failed";
  const tocAllReady =
    data?.tocTotal != null &&
    data.tocTotal > 0 &&
    (data.tocReadyCount ?? 0) >= data.tocTotal;
  const done =
    data?.status === "sent" ||
    data?.reportStatus === "sent" ||
    (Boolean(data) &&
      data!.totalJobs > 0 &&
      data!.completedJobs >= data!.totalJobs &&
      (data?.tocTotal == null || tocAllReady) &&
      !failed);
  const late = !terminal && elapsedSec >= 600;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[375px] flex-col bg-[#1A1228] text-[#F5F0E8]">
      <header className="sticky top-0 z-10 border-b border-white/10 bg-[#1A1228]/95 px-4 py-3 backdrop-blur">
        <p className="text-xs tracking-wide text-[#C9A35B]">혜안아씨 리포트</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="text-sm font-medium">
            {failed
              ? "리포트 생성을 끝내지 못했어. 문의가 필요하면 주문 번호를 알려줘."
              : done
                ? "완성됐어"
                : late
                  ? "조금 늦어지고 있어. 완성되면 바로 메일로 보낼게."
                  : `아씨가 네 리포트를 쓰는 중 (${data?.completedJobs ?? 0}/${data?.totalJobs ?? 12}장)`}
          </p>
          {/* 소요 시간은 고객 화면에 보이지 않는다(dev 화면에서만) */}
          {(showTimings || showDevDiagnostics) && (
            <span className="shrink-0 text-xs text-white/50" aria-live="polite">
              {terminal ? `총 ${elapsedSec}s` : `${elapsedSec}s`}
            </span>
          )}
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-[#C9A35B] transition-all duration-500"
            style={{
              width: `${Math.min(100, ((data?.completedJobs ?? 0) / (data?.totalJobs || 12)) * 100)}%`,
            }}
          />
        </div>
      </header>

      {error && <p className="px-4 py-2 text-sm text-red-300">{error}</p>}

      {failed && (
        <div className="border-b border-white/10 px-4 py-3 text-sm text-red-200/90">
          <p>리포트 생성을 끝내지 못했어. 문의가 필요하면 주문 번호를 알려줘.</p>
          {showDevDiagnostics && data?.failReason && (
            <p className="mt-2 break-words text-xs text-red-200/70">원인: {data.failReason}</p>
          )}
        </div>
      )}

      {data?.chart && (
        <section className="border-b border-white/10 px-4 py-4">
          <p className="text-xs text-white/50">사주팔자 · {data.chart.ilju}일주</p>
          <div className="mt-2 grid grid-cols-4 gap-1 text-center text-sm">
            {(
              [
                ["시", data.chart.pillars.hour],
                ["일", data.chart.pillars.day],
                ["월", data.chart.pillars.month],
                ["년", data.chart.pillars.year],
              ] as const
            ).map(([label, p]) => (
              <div key={label} className="rounded bg-white/5 py-2">
                <p className="text-[10px] text-white/40">{label}</p>
                <p className="font-serif text-lg">{p ? `${p.stem}${p.branch}` : "—"}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {data?.core && (
        <section className="border-b border-white/10 px-4 py-4">
          <p className="text-xs text-[#C9A35B]">핵심 한 줄</p>
          <p className="mt-1 font-serif text-base leading-relaxed">{data.core.oneLine}</p>
          {mainYearStars.length === 12 && (
            <>
              <p className="mt-3 text-[11px] text-white/60">{data.yearRoles.main}년 월별 흐름</p>
              <div className="mt-1.5 grid grid-cols-6 gap-1">
                {mainYearStars.map((m) => (
                  <div key={m.ym} className="rounded bg-white/5 py-1 text-center">
                    <p className="text-[9px] text-white/40">{Number(m.ym.slice(5))}월</p>
                    <p className="text-xs text-[#C9A35B]">{"★".repeat(m.score)}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {showTimings && data?.timings && (
        <section className="border-b border-white/10 px-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#C9A35B]">장별 대기·실행 시간</p>
            {showDevDiagnostics && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={reprocessBusy !== null || regenBusy !== null}
                  onClick={() => void reprocessAll("postprocess")}
                  className="rounded border border-emerald-300/40 px-2 py-0.5 text-[10px] text-emerald-100 disabled:opacity-50"
                >
                  {reprocessBusy === "postprocess" ? "적용 중…" : "후처리만 다시 적용"}
                </button>
                <button
                  type="button"
                  disabled={reprocessBusy !== null || regenBusy !== null}
                  onClick={() => void reprocessAll("rewrite")}
                  className="rounded border border-sky-300/40 px-2 py-0.5 text-[10px] text-sky-100 disabled:opacity-50"
                >
                  {reprocessBusy === "rewrite" ? "교정 중…" : "후처리+교정 다시"}
                </button>
              </div>
            )}
          </div>
          {showDevDiagnostics &&
            data.crossSectionRepeats &&
            data.crossSectionRepeats.length > 0 && (
              <div className="mt-2 rounded bg-amber-950/40 px-2 py-1.5 text-[10px] text-amber-100/90">
                <p className="font-medium">
                  장 사이 반복 경고 (cross_section_repeat {data.crossSectionRepeats.length}건)
                </p>
                {data.crossSectionRepeats.slice(0, 5).map((r, i) => (
                  <p key={i} className="mt-0.5 text-white/70">
                    “{r.phrase.slice(0, 36)}…” ({r.sectionIds.join(", ")})
                  </p>
                ))}
              </div>
            )}
          {showDevDiagnostics &&
            data.reportMonthConflicts &&
            data.reportMonthConflicts.length > 0 && (
              <div className="mt-2 rounded bg-rose-950/40 px-2 py-1.5 text-[10px] text-rose-100/90">
                <p className="font-medium">
                  장 사이 달 충돌 경고 (month_conflict {data.reportMonthConflicts.length}건)
                </p>
                {data.reportMonthConflicts.slice(0, 5).map((c, i) => (
                  <p key={i} className="mt-0.5 text-white/70">
                    {c.sectionId}: {c.issue.match} (L{c.issue.line})
                  </p>
                ))}
              </div>
            )}
          {data.sectionsPublishedAt && (
            <p className="mt-1 text-[10px] text-white/40">
              section batch 발행 {formatClock(data.sectionsPublishedAt)}
            </p>
          )}
          <ul className="mt-2 space-y-3 text-[11px]">
            {data.timings.map((t) => {
              const reflected = reflectedAt[t.id] ?? null;
              const reflectLag = (() => {
                if (!t.completedAt || !reflected) return null;
                return Math.max(0, Date.parse(reflected) - Date.parse(t.completedAt));
              })();
              return (
                <li key={t.id} className="rounded bg-white/5 px-2 py-2">
                  <div className="flex justify-between gap-2">
                    <span className={t.done ? "text-white/90" : "text-white/40"}>{t.label}</span>
                    <span className="max-w-[55%] text-right tabular-nums text-white/60">
                      {timingStatusLabel(t)}
                    </span>
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-white/45">
                    <span>발행 {formatClock(t.publishedAt)}</span>
                    <span>시작 {formatClock(t.startedAt)}</span>
                    <span>완료 {formatClock(t.completedAt)}</span>
                    <span>화면 {formatClock(reflected)}</span>
                    <span>대기 {formatMs(t.waitMs)}</span>
                    <span>화면지연 {formatMs(reflectLag)}</span>
                    <span>stop {t.stopReason ?? "—"}</span>
                    <span>
                      out{" "}
                      {t.outputTokens != null ? t.outputTokens.toLocaleString("ko-KR") : "—"}
                    </span>
                    <span>
                      in {t.inputTokens != null ? t.inputTokens.toLocaleString("ko-KR") : "—"}
                    </span>
                    <span>
                      시도 {t.attempts != null && t.attempts > 0 ? t.attempts : "—"}회
                      {t.continued ? " · 이어씀" : ""}
                    </span>
                    <span className="col-span-2">
                      원문 {t.rawCharCount != null ? t.rawCharCount.toLocaleString("ko-KR") : "—"}자
                      {" / "}
                      저장 {t.charCount != null ? t.charCount.toLocaleString("ko-KR") : "—"}자
                      {" / "}
                      out {t.outputTokens != null ? t.outputTokens.toLocaleString("ko-KR") : "—"}
                      {" / "}
                      글자당{" "}
                      {t.tokensPerChar != null ? `${t.tokensPerChar}` : "—"}토큰
                    </span>
                    {showDevDiagnostics &&
                      t.contentBlockCounts &&
                      Object.keys(t.contentBlockCounts).length > 0 && (
                        <span className="col-span-2 text-white/35">
                          blocks{" "}
                          {Object.entries(t.contentBlockCounts)
                            .map(([k, v]) => `${k}×${v}`)
                            .join(" · ")}
                        </span>
                      )}
                  </div>
                  {showDevDiagnostics && t.lengthStatus === "over" && (
                    <p className="mt-1 text-[10px] text-orange-300/90">분량 초과</p>
                  )}
                  {showDevDiagnostics && t.lengthStatus === "under" && (
                    <p className="mt-1 text-[10px] text-sky-300/90">분량 부족</p>
                  )}
                  {showDevDiagnostics && t.styleRewrites && t.styleRewrites.length > 0 && (
                    <div className="mt-1 space-y-1 text-[10px] text-emerald-200/85">
                      <p>교정 {t.styleRewrites.length}문장</p>
                      {t.styleRewrites.slice(0, 6).map((r, i) => (
                        <p key={i} className="text-white/45">
                          <span className="text-rose-200/70">전</span> {r.before}
                          <br />
                          <span className="text-emerald-200/80">후</span> {r.after || "(삭제)"}
                        </p>
                      ))}
                      {t.styleRewrites.length > 6 ? (
                        <p className="text-white/35">…외 {t.styleRewrites.length - 6}문장</p>
                      ) : null}
                    </div>
                  )}
                  {showDevDiagnostics && t.rawBody && t.finalBody && (
                    <details className="mt-1 text-[10px] text-white/60">
                      <summary className="cursor-pointer text-sky-200/80">
                        {t.rawBody !== t.finalBody
                          ? "교정 전/후 차이 보기 (rawBody)"
                          : "교정 전 원문 보기 (변경 없음)"}
                      </summary>
                      <div className="mt-1 max-h-64 space-y-1 overflow-y-auto rounded bg-black/30 p-2 font-mono text-[10px] leading-relaxed">
                        {(() => {
                          const beforeLines = t.rawBody.split("\n");
                          const afterLines = t.finalBody.split("\n");
                          const maxLen = Math.max(beforeLines.length, afterLines.length);
                          const diffs: { idx: number; before?: string; after?: string }[] = [];
                          for (let i = 0; i < maxLen; i++) {
                            if (beforeLines[i] !== afterLines[i]) {
                              diffs.push({
                                idx: i + 1,
                                before: beforeLines[i],
                                after: afterLines[i],
                              });
                            }
                          }
                          if (diffs.length === 0) {
                            return <p className="text-white/45">교정 전/후 본문이 동일합니다.</p>;
                          }
                          return diffs.slice(0, 30).map((d) => (
                            <div key={d.idx} className="border-b border-white/10 pb-1">
                              <p className="text-white/35">L{d.idx}</p>
                              {d.before !== undefined && (
                                <p className="whitespace-pre-wrap text-rose-200/80">- {d.before}</p>
                              )}
                              {d.after !== undefined && (
                                <p className="whitespace-pre-wrap text-emerald-200/85">
                                  + {d.after}
                                </p>
                              )}
                            </div>
                          ));
                        })()}
                      </div>
                    </details>
                  )}
                  {showDevDiagnostics && t.styleIssues && t.styleIssues.length > 0 && (
                    <p className="mt-1 text-[10px] text-amber-200/80">
                      문장 경고 {t.styleIssues.length}:{" "}
                      {t.styleIssues
                        .slice(0, 4)
                        .map((i) => `${i.kind}:${i.match}`)
                        .join(", ")}
                      {t.styleIssues.length > 4 ? "…" : ""}
                    </p>
                  )}
                  {showDevDiagnostics && t.id !== "core" && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[10px] text-white/45">
                        이 장 비용{" "}
                        {(() => {
                          const usd = jobCostUsd(t);
                          return usd != null ? `$${usd.toFixed(4)}` : "—";
                        })()}
                      </span>
                      <button
                        type="button"
                        disabled={regenBusy === t.id}
                        onClick={() => void regenSection(t.id)}
                        className="rounded border border-amber-200/40 px-2 py-0.5 text-[10px] text-amber-100 disabled:opacity-50"
                      >
                        {regenBusy === t.id ? "재생성 중…" : "이 장만 다시 생성"}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {showDevDiagnostics && regenMsg && (
            <p className="mt-2 text-[10px] text-amber-100/80">{regenMsg}</p>
          )}
          <p className="mt-2 text-[10px] text-white/40">
            전체 소요:{" "}
            {(() => {
              const corePub = data.timings.find((t) => t.id === "core")?.publishedAt;
              const lastReflect = Object.values(reflectedAt).reduce<string | null>((acc, iso) => {
                if (!iso) return acc;
                if (!acc || Date.parse(iso) > Date.parse(acc)) return iso;
                return acc;
              }, null);
              if (!corePub || !lastReflect) return "—";
              return formatMs(Math.max(0, Date.parse(lastReflect) - Date.parse(corePub)));
            })()}{" "}
            (core 발행 → 마지막 장 화면)
          </p>
          {data.usage && (
            <p className="mt-1 text-[10px] text-white/40">
              총 토큰(실패·잘림 포함) in {data.usage.totalInputTokens.toLocaleString("ko-KR")} · out{" "}
              {data.usage.totalOutputTokens.toLocaleString("ko-KR")} · 캐시 읽기{" "}
              {(data.usage.totalCacheReadTokens ?? 0).toLocaleString("ko-KR")} / 쓰기{" "}
              {(data.usage.totalCacheCreationTokens ?? 0).toLocaleString("ko-KR")} · 예상 $
              {data.usage.estimatedUsd.toFixed(4)}
              {data.usage.callCount != null ? ` · API ${data.usage.callCount}회` : ""}
              {" · "}
              폴링 {REPORT_POLL_MS / 1000}s
              {terminal ? " · 폴링 종료" : ""}
            </p>
          )}
        </section>
      )}

      <nav className="border-b border-white/10 px-4 py-3">
        <p className="text-xs text-white/50">목차</p>
        <ol className="mt-2 space-y-1">
          {(data?.toc ?? []).map((item, i) => (
            <li key={item.id} className="flex items-center gap-2 text-sm">
              <span className="w-5 text-white/30">{i + 1}</span>
              <span className={item.ready ? "text-white" : "text-white/35"}>{item.title}</span>
              {!item.ready && <span className="text-[10px] text-white/25">쓰는 중…</span>}
            </li>
          ))}
        </ol>
      </nav>

      <div className="flex-1 space-y-6 px-4 py-6">
        {(data?.toc ?? []).map((item) => {
          const md = data?.sections[item.id];
          const jobId = jobIdForTocSection(item.id);
          const timing = data?.timings?.find((t) => t.id === jobId);
          const usd = timing ? jobCostUsd(timing) : null;
          return (
            <article key={item.id} id={item.id} className="scroll-mt-20">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-serif text-lg text-[#C9A35B]">{item.title}</h2>
                {showDevDiagnostics && jobId && md && (
                  <div className="flex flex-col items-end gap-1">
                    <button
                      type="button"
                      disabled={regenBusy === jobId}
                      onClick={() => void regenSection(jobId)}
                      className="rounded border border-[#C9A35B]/40 px-2 py-1 text-[10px] text-[#C9A35B] disabled:opacity-50"
                    >
                      {regenBusy === jobId ? "재생성 중…" : "이 장만 다시 생성"}
                    </button>
                    <span className="text-[10px] text-white/40">
                      이 장 비용 {usd != null ? `$${usd.toFixed(4)}` : "—"}
                    </span>
                  </div>
                )}
              </div>
              {md ? (
                <pre className="mt-3 whitespace-pre-wrap font-sans text-sm leading-7 text-white/85">
                  {stripSectionMarkers(md)}
                </pre>
              ) : (
                <div className="mt-3 space-y-2" aria-hidden>
                  <div className="h-3 animate-pulse rounded bg-white/10" />
                  <div className="h-3 w-5/6 animate-pulse rounded bg-white/10" />
                  <div className="h-3 w-4/6 animate-pulse rounded bg-white/10" />
                </div>
              )}
            </article>
          );
        })}
      </div>

      {done && !failed && (
        <footer className="border-t border-white/10 px-4 py-6 text-center text-sm text-white/70">
          {/* 개발용 자리표시 문구는 고객 화면에 보이지 않는다(dev 화면에서만) */}
          {showDevDiagnostics && <p>같은 내용을 메일로도 보낼 자리야. (지금은 발송 자리표시)</p>}
          <button
            type="button"
            className="mt-3 rounded-full border border-[#C9A35B]/50 px-5 py-2 text-[#C9A35B]"
            onClick={() => window.print()}
          >
            PDF로 저장
          </button>
        </footer>
      )}
    </div>
  );
}
