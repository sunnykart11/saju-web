"use client";

import { useCallback, useEffect, useState } from "react";
import { ReportView, type ReportPollResponse } from "@/components/ReportView";

type StartResult = {
  orderId: string;
  viewToken: string;
  yearRoles: { review: number; main: number };
  mockAi: boolean;
  source?: "live" | "golden";
};

const LAST_DEV_ORDER_KEY = "saju-web:dev:last-order";

function saveLastDevOrder(result: StartResult) {
  try {
    localStorage.setItem(LAST_DEV_ORDER_KEY, JSON.stringify(result));
  } catch {
    /* ignore quota */
  }
}

function loadLastDevOrder(): StartResult | null {
  try {
    const raw = localStorage.getItem(LAST_DEV_ORDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StartResult>;
    if (!parsed.orderId || !parsed.viewToken) return null;
    return {
      orderId: parsed.orderId,
      viewToken: parsed.viewToken,
      yearRoles: parsed.yearRoles ?? { review: 2026, main: 2027 },
      mockAi: Boolean(parsed.mockAi),
      source: parsed.source,
    };
  } catch {
    return null;
  }
}

function syncUrl(orderId: string, viewToken: string) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("orderId", orderId);
    url.searchParams.set("t", viewToken);
    window.history.replaceState(null, "", `${url.pathname}?${url.searchParams.toString()}`);
  } catch {
    /* ignore */
  }
}

function clearUrlParams() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("orderId");
    url.searchParams.delete("t");
    window.history.replaceState(null, "", url.pathname);
  } catch {
    /* ignore */
  }
}

/** 프로덕션에서는 API가 404. 페이지는 클라이언트만이라 빌드에는 포함된다. */
export default function DevReportPage() {
  const [running, setRunning] = useState<StartResult | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [expiredNotice, setExpiredNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [goldenBusy, setGoldenBusy] = useState(false);
  /** DEV_FAIL_INJECT=1 일 때만 핸들러가 실패를 주입. UI 기본은 꺼 둠. */
  const [failOnce, setFailOnce] = useState(false);
  /** true면 측정표·경고 없이 고객이 보는 ReportView만 */
  const [customerView, setCustomerView] = useState(false);

  // URL(?orderId&t) 또는 localStorage 마지막 주문을 Redis에서 자동 복원
  useEffect(() => {
    let alive = true;
    const restore = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const urlOrderId = params.get("orderId");
        const urlToken = params.get("t");
        const saved = loadLastDevOrder();
        const orderId = urlOrderId || saved?.orderId || "";
        const viewToken = urlToken || saved?.viewToken || "";
        if (!orderId || !viewToken) {
          if (alive) setRestoring(false);
          return;
        }

        const res = await fetch(
          `/api/report/${encodeURIComponent(orderId)}?t=${encodeURIComponent(viewToken)}`,
        );
        if (!res.ok) {
          if (alive) {
            setExpiredNotice(
              `이전 주문(${orderId.slice(0, 8)}…)을 Redis에서 찾지 못했어. golden 샘플을 불러오거나 새로 시작해.`,
            );
            setRestoring(false);
          }
          return;
        }
        const data = (await res.json()) as ReportPollResponse;
        const hasReportData = Boolean(
          data.chart || data.core || data.completedJobs > 0 || data.status !== "sent",
        );
        if (!hasReportData) {
          if (alive) {
            setExpiredNotice(
              `이전 주문(${orderId.slice(0, 8)}…)의 리포트가 Redis에서 만료되어 지워졌어. golden 샘플을 불러오거나 새로 시작해.`,
            );
            setRestoring(false);
          }
          return;
        }

        const restored: StartResult = {
          orderId,
          viewToken,
          yearRoles: data.yearRoles,
          mockAi: saved?.orderId === orderId ? saved.mockAi : false,
          source: saved?.orderId === orderId ? saved.source : "live",
        };
        if (alive) {
          setRunning(restored);
          syncUrl(orderId, viewToken);
          saveLastDevOrder(restored);
          setRestoring(false);
        }
      } catch {
        if (alive) {
          setExpiredNotice("이전 리포트를 불러오지 못했어. golden 샘플을 불러오거나 새로 시작해.");
          setRestoring(false);
        }
      }
    };
    void restore();
    return () => {
      alive = false;
    };
  }, []);

  const start = useCallback(async () => {
    setBusy(true);
    setError(null);
    setExpiredNotice(null);
    setCustomerView(false);
    try {
      const res = await fetch("/api/dev/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "테스트",
          gender: "M",
          year: 1990,
          month: 5,
          day: 15,
          hour: 10,
          minute: 30,
          concern: "방향",
          question: "올해 이직해도 될까?",
          failOnceJobId: failOnce ? "money" : undefined,
        }),
      });
      const json = (await res.json()) as StartResult & { error?: string };
      if (!res.ok) {
        setError(json.error ?? `start failed (${res.status})`);
        return;
      }
      const next: StartResult = { ...json, source: "live" };
      setRunning(next);
      syncUrl(next.orderId, next.viewToken);
      saveLastDevOrder(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "start failed");
    } finally {
      setBusy(false);
    }
  }, [failOnce]);

  const loadGolden = useCallback(async () => {
    setGoldenBusy(true);
    setError(null);
    setExpiredNotice(null);
    setCustomerView(false);
    try {
      const res = await fetch("/api/dev/load-golden", { method: "POST" });
      const json = (await res.json()) as StartResult & { error?: string };
      if (!res.ok) {
        setError(json.error ?? `load-golden failed (${res.status})`);
        return;
      }
      const next: StartResult = { ...json, source: "golden" };
      setRunning(next);
      syncUrl(next.orderId, next.viewToken);
      saveLastDevOrder(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "load-golden failed");
    } finally {
      setGoldenBusy(false);
    }
  }, []);

  const resetToMenu = useCallback(() => {
    setRunning(null);
    setCustomerView(false);
    clearUrlParams();
  }, []);

  if (running) {
    if (customerView) {
      return (
        <div>
          <div className="sticky top-0 z-20 mx-auto flex max-w-[375px] items-center justify-between gap-2 border-b border-white/10 bg-[#1A1228]/95 px-3 py-2 text-[11px] text-white/60 backdrop-blur">
            <span>고객 화면 미리보기</span>
            <button
              type="button"
              onClick={() => setCustomerView(false)}
              className="rounded-full border border-[#C9A35B]/50 px-3 py-1 text-[#C9A35B]"
            >
              개발 화면으로
            </button>
          </div>
          <ReportView orderId={running.orderId} viewToken={running.viewToken} />
        </div>
      );
    }

    return (
      <div>
        <div className="mx-auto flex max-w-[375px] flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-100/90">
          <span>
            DEV{running.source === "golden" ? " (golden)" : ""} · orderId=
            {running.orderId.slice(0, 8)}… · MOCK_AI={String(running.mockAi)} ·{" "}
            {running.yearRoles.review}/{running.yearRoles.main}
            {failOnce ? " · money 장 1회 실패→재시도" : ""}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCustomerView(true)}
              className="rounded-full border border-amber-200/40 px-2.5 py-1 text-amber-50"
            >
              고객 화면
            </button>
            <button
              type="button"
              onClick={resetToMenu}
              className="rounded-full border border-white/25 px-2.5 py-1 text-white/75"
            >
              처음으로
            </button>
          </div>
        </div>
        <ReportView
          orderId={running.orderId}
          viewToken={running.viewToken}
          showTimings
          showDevDiagnostics
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[375px] flex-col justify-center gap-4 bg-[#1A1228] px-6 text-[#F5F0E8]">
      <p className="text-xs tracking-wide text-[#C9A35B]">개발 전용 /dev/report</p>
      <h1 className="font-serif text-2xl">결제 없이 리포트 파이프라인</h1>
      <p className="text-sm leading-relaxed text-white/70">
        테스트 생일(1990-05-15 10:30)로 core → section 11 → send(자리표시)를 돌린다. 실행하면 주소와
        localStorage에 주문 번호가 저장되어 새로고침해도 Redis에서 자동으로 다시 불러온다.
      </p>
      {restoring && <p className="text-xs text-white/50">이전 리포트를 Redis에서 확인하는 중…</p>}
      {expiredNotice && (
        <p className="rounded border border-amber-400/30 bg-amber-950/30 px-3 py-2 text-xs leading-relaxed text-amber-100/90">
          {expiredNotice}
        </p>
      )}
      <label className="flex items-center gap-2 text-sm text-white/80">
        <input
          type="checkbox"
          checked={failOnce}
          onChange={(e) => setFailOnce(e.target.checked)}
          className="accent-[#C9A35B]"
        />
        money 장 1회 실패 주입 (서버 DEV_FAIL_INJECT=1 일 때만 동작)
      </label>
      {error && <p className="text-sm text-red-300">{error}</p>}
      <button
        type="button"
        disabled={busy || goldenBusy}
        onClick={() => void start()}
        className="rounded-full bg-[#C9A35B] px-5 py-3 text-sm font-medium text-[#1A1228] disabled:opacity-50"
      >
        {busy ? "시작하는 중…" : "테스트 리포트 시작"}
      </button>
      <button
        type="button"
        disabled={busy || goldenBusy}
        onClick={() => void loadGolden()}
        className="rounded-full border border-[#C9A35B]/60 px-5 py-3 text-sm font-medium text-[#C9A35B] disabled:opacity-50"
      >
        {goldenBusy ? "golden 불러오는 중…" : "golden 샘플 불러오기"}
      </button>
    </div>
  );
}
