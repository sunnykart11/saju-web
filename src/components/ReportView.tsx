"use client";

import { useEffect, useRef, useState } from "react";

const STORAGE_PREFIX = "saju-web:report:";
const STORAGE_DAYS = 7;

export type ReportPollResponse = {
  orderId: string;
  status: string;
  reportStatus: string;
  yearRoles: { review: number; main: number; next: number };
  completedJobs: number;
  totalJobs: number;
  core: {
    oneLine: string;
    keywords: string[];
    months: { ym: string; score: number; tag: string; line: string }[];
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
  timings: { id: string; label: string; durationMs: number | null; done: boolean }[];
  createdAt: string;
  sentAt: string | null;
};

type Props = {
  orderId: string;
  viewToken: string;
  showTimings?: boolean;
};

function formatMs(ms: number | null): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function saveLocal(orderId: string, data: ReportPollResponse) {
  try {
    const key = `${STORAGE_PREFIX}${orderId}`;
    localStorage.setItem(
      key,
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

export function ReportView({ orderId, viewToken, showTimings = false }: Props) {
  const [data, setData] = useState<ReportPollResponse | null>(() => loadLocal(orderId));
  const [error, setError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const started = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    started.current = Date.now();

    const tick = async () => {
      try {
        const res = await fetch(`/api/report/${orderId}?t=${encodeURIComponent(viewToken)}`);
        if (!res.ok) {
          if (!cancelled) setError(`조회 실패 (${res.status})`);
          return;
        }
        const json = (await res.json()) as ReportPollResponse;
        if (cancelled) return;
        setData(json);
        setError(null);
        if (json.status === "sent" || json.reportStatus === "sent" || json.status === "failed") {
          saveLocal(orderId, json);
          return;
        }
      } catch {
        if (!cancelled) setError("네트워크 오류");
      }
      if (!cancelled) timer = setTimeout(tick, 2000);
    };

    void tick();
    const clock = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started.current) / 1000));
    }, 1000);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      clearInterval(clock);
    };
  }, [orderId, viewToken]);

  const done = data?.status === "sent" || data?.reportStatus === "sent";
  const failed = data?.status === "failed";
  const late = elapsedSec >= 600;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[375px] flex-col bg-[#1A1228] text-[#F5F0E8]">
      <header className="sticky top-0 z-10 border-b border-white/10 bg-[#1A1228]/95 px-4 py-3 backdrop-blur">
        <p className="text-xs tracking-wide text-[#C9A35B]">혜안아씨 리포트</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="text-sm font-medium">
            {failed
              ? "생성에 문제가 생겼어"
              : done
                ? "완성됐어"
                : late
                  ? "조금 늦어지고 있어. 완성되면 바로 메일로 보낼게"
                  : `아씨가 네 리포트를 쓰는 중 (${data?.completedJobs ?? 0}/${data?.totalJobs ?? 12}장)`}
          </p>
          <span className="shrink-0 text-xs text-white/50">{elapsedSec}s</span>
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
                <p className="font-serif text-lg">
                  {p ? `${p.stem}${p.branch}` : data.chart?.birthTimeKnown === false ? "—" : "—"}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {data?.core && (
        <section className="border-b border-white/10 px-4 py-4">
          <p className="text-xs text-[#C9A35B]">핵심 한 줄</p>
          <p className="mt-1 font-serif text-base leading-relaxed">{data.core.oneLine}</p>
          <div className="mt-3 grid grid-cols-6 gap-1">
            {data.core.months.slice(0, 12).map((m) => (
              <div key={m.ym} className="rounded bg-white/5 py-1 text-center">
                <p className="text-[9px] text-white/40">{m.ym.slice(5)}</p>
                <p className="text-xs text-[#C9A35B]">{"★".repeat(m.score)}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[10px] text-white/40">신년 12개월 미리보기 (전체는 본문)</p>
        </section>
      )}

      {showTimings && data?.timings && (
        <section className="border-b border-white/10 px-4 py-4">
          <p className="text-xs font-medium text-[#C9A35B]">장별 소요 시간</p>
          <ul className="mt-2 space-y-1 text-xs">
            {data.timings.map((t) => (
              <li key={t.id} className="flex justify-between gap-2 text-white/70">
                <span className={t.done ? "text-white/90" : "text-white/40"}>{t.label}</span>
                <span className="tabular-nums">{t.done ? formatMs(t.durationMs) : "대기"}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[10px] text-white/40">
            합계{" "}
            {formatMs(
              data.timings.reduce((s, t) => s + (t.durationMs ?? 0), 0) || null,
            )}
          </p>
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
          return (
            <article key={item.id} id={item.id} className="scroll-mt-20">
              <h2 className="font-serif text-lg text-[#C9A35B]">{item.title}</h2>
              {md ? (
                <pre className="mt-3 whitespace-pre-wrap font-sans text-sm leading-7 text-white/85">
                  {md}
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

      {done && (
        <footer className="border-t border-white/10 px-4 py-6 text-center text-sm text-white/70">
          <p>같은 내용을 메일로도 보낼 자리야. (지금은 발송 자리표시)</p>
          <button
            type="button"
            className="mt-3 rounded-full border border-[#C9A35B]/50 px-5 py-2 text-[#C9A35B]"
            onClick={() => window.print()}
          >
            PDF로 저장
          </button>
          <p className="mt-2 text-[10px] text-white/40">이 기기에선 7일간 다시 볼 수 있어.</p>
        </footer>
      )}
    </div>
  );
}
