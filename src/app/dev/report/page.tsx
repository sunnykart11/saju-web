"use client";

import { useCallback, useState } from "react";
import { ReportView } from "@/components/ReportView";

type StartResult = {
  orderId: string;
  viewToken: string;
  yearRoles: { review: number; main: number };
  mockAi: boolean;
};

/** 프로덕션에서는 API가 404. 페이지는 클라이언트만이라 빌드에는 포함된다. */
export default function DevReportPage() {
  const [running, setRunning] = useState<StartResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** DEV_FAIL_INJECT=1 일 때만 핸들러가 실패를 주입. UI 기본은 꺼 둠. */
  const [failOnce, setFailOnce] = useState(false);
  /** true면 측정표·경고 없이 고객이 보는 ReportView만 */
  const [customerView, setCustomerView] = useState(false);

  const start = useCallback(async () => {
    setBusy(true);
    setError(null);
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
      setRunning(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "start failed");
    } finally {
      setBusy(false);
    }
  }, [failOnce]);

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
            DEV · orderId={running.orderId.slice(0, 8)}… · MOCK_AI={String(running.mockAi)} ·{" "}
            {running.yearRoles.review}/{running.yearRoles.main}
            {failOnce ? " · money 장 1회 실패→재시도" : ""}
          </span>
          <button
            type="button"
            onClick={() => setCustomerView(true)}
            className="shrink-0 rounded-full border border-amber-200/40 px-3 py-1 text-amber-50"
          >
            고객 화면으로 보기
          </button>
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
        테스트 생일(1990-05-15 10:30)로 core → section 11 → send(자리표시)를 돌린다. MOCK_AI=1과
        QStash 로컬(QSTASH_DEV=true)을 권장한다. 시작 후 상단에서 「고객 화면으로 보기」로 측정표
        없는 화면을 확인할 수 있다.
      </p>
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
        disabled={busy}
        onClick={() => void start()}
        className="rounded-full bg-[#C9A35B] px-5 py-3 text-sm font-medium text-[#1A1228] disabled:opacity-50"
      >
        {busy ? "시작하는 중…" : "테스트 리포트 시작"}
      </button>
    </div>
  );
}
