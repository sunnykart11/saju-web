/** PRD 7-2: 2초 폴링 */
export const REPORT_POLL_MS = 2000;

export type ReportPollStatus = {
  status: string;
  reportStatus: string;
  completedJobs: number;
  totalJobs: number;
  /** 목차 중 본문이 준비된 수 (없으면 completedJobs만으로 판정 — 구형 응답) */
  tocReadyCount?: number;
  tocTotal?: number;
};

/** 완료(모든 장 화면 표시·ready·sent) 또는 실패면 폴링·타이머를 멈춘다 */
export function isReportTerminal(data: ReportPollStatus): boolean {
  if (data.status === "failed" || data.reportStatus === "failed" || data.status === "refunded") return true;
  if (data.status === "sent" || data.status === "ready" || data.reportStatus === "sent") return true;
  // 저장 완료여도 목차 본문이 비어 있으면 계속 폴링
  if (
    data.tocTotal != null &&
    data.tocTotal > 0 &&
    (data.tocReadyCount ?? 0) < data.tocTotal
  ) {
    return false;
  }
  if (data.totalJobs > 0 && data.completedJobs >= data.totalJobs) return true;
  return false;
}

export function shouldScheduleNextPoll(
  cancelled: boolean,
  data: ReportPollStatus | null,
): boolean {
  if (cancelled) return false;
  if (data && isReportTerminal(data)) return false;
  return true;
}

type ReportPoller = {
  start: () => void;
  stop: () => void;
  getPollCount: () => number;
};

/**
 * 폴링 루프. stop() 또는 단말 상태면 다음 요청을 예약하지 않는다.
 * 언마운트·탭 이탈 시 stop()으로 타이머를 정리한다.
 */
export function createReportPoller(opts: {
  fetchReport: () => Promise<ReportPollStatus>;
  onUpdate: (data: ReportPollStatus) => void;
  onError?: (message: string) => void;
  pollMs?: number;
}): ReportPoller {
  const pollMs = opts.pollMs ?? REPORT_POLL_MS;
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pollCount = 0;

  const clear = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const schedule = () => {
    if (cancelled) return;
    timer = setTimeout(() => {
      void tick();
    }, pollMs);
  };

  const tick = async () => {
    if (cancelled) return;
    pollCount += 1;
    let data: ReportPollStatus | null = null;
    try {
      data = await opts.fetchReport();
      if (cancelled) return;
      opts.onUpdate(data);
    } catch (err) {
      if (cancelled) return;
      opts.onError?.(err instanceof Error ? err.message : "network");
    }
    if (!shouldScheduleNextPoll(cancelled, data)) return;
    schedule();
  };

  return {
    start() {
      void tick();
    },
    stop() {
      cancelled = true;
      clear();
    },
    getPollCount() {
      return pollCount;
    },
  };
}
