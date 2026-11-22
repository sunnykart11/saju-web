export type ErrorUsageCall = {
  phase: "primary" | "continue" | "repair" | "rewrite";
  model?: "claude-haiku-5-5" | "claude-sonnet-5-5";
  inputTokens: number | null;
  outputTokens: number | null;
  stopReason: string | null;
};

/** QStash가 재시도하면 안 되는 오류 (Anthropic 400·401 등) */
export class NonRetryableJobError extends Error {
  readonly code = "non_retryable";
  readonly userMessage: string;
  /** 실패 직전까지의 API 호출(비용 집계용) */
  readonly usageCalls: ErrorUsageCall[];
  /** section만 실패 처리 (주문 전체 failed 아님) */
  readonly sectionOnly: boolean;

  constructor(
    message: string,
    userMessage?: string,
    opts?: { usageCalls?: ErrorUsageCall[]; sectionOnly?: boolean },
  ) {
    super(message);
    this.name = "NonRetryableJobError";
    this.userMessage = userMessage ?? message;
    this.usageCalls = opts?.usageCalls ?? [];
    this.sectionOnly = opts?.sectionOnly ?? false;
  }
}

export function isNonRetryableJobError(err: unknown): err is NonRetryableJobError {
  return err instanceof NonRetryableJobError;
}

/** 빈 응답·검증 실패·429·5xx 등 → QStash 재시도 */
export class RetryableJobError extends Error {
  readonly code = "retryable";
  readonly httpStatus: number;
  readonly usageCalls: ErrorUsageCall[];

  constructor(message: string, httpStatus: number, usageCalls: ErrorUsageCall[] = []) {
    super(message);
    this.name = "RetryableJobError";
    this.httpStatus = httpStatus;
    this.usageCalls = usageCalls;
  }
}

export function isRetryableJobError(err: unknown): err is RetryableJobError {
  return err instanceof RetryableJobError;
}
