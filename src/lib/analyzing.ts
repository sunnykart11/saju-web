export const ANALYZING_LINES = [
  "명식을 펼치는 중이야…",
  "네가 태어난 날의 하늘을 읽는 중…",
  "흠… 이거 재밌는 팔자네.",
] as const;

/** 응답이 아주 빨라도 화면이 깜빡이지 않게 최소로 보여 주는 시간(ms) */
export const ANALYZING_MIN_MS = 3000;
export const ANALYZING_LINE_MS = 1000;
export const ANALYZING_TIMEOUT_MS = 10_000;

export const ANALYZING_ERROR_MESSAGE =
  "잠깐, 하늘이 흐려서 잘 안 보여. 다시 볼게";

export const ANALYZING_RETRY_LABEL = "다시 시도";

/** 최소 연출 시간과 API 완료가 둘 다 끝났는지. */
export function canLeaveAnalyzing(opts: {
  previewSettled: boolean;
  startedAt: number;
  now: number;
  minMs?: number;
}): boolean {
  const minMs = opts.minMs ?? ANALYZING_MIN_MS;
  return opts.previewSettled && opts.now - opts.startedAt >= minMs;
}

export function isAnalyzingTimedOut(opts: {
  startedAt: number;
  now: number;
  timeoutMs?: number;
}): boolean {
  const timeoutMs = opts.timeoutMs ?? ANALYZING_TIMEOUT_MS;
  return opts.now - opts.startedAt >= timeoutMs;
}

export function nextAnalyzingLineIndex(current: number): number {
  return Math.min(current + 1, ANALYZING_LINES.length - 1);
}
