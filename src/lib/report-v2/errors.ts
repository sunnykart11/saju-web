/** 호출 원장에 남길 API 호출 한 건(실패 직전까지의 호출도 비용에 넣는다) */
export type ErrorUsageCall = {
  phase: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens?: number;
  cacheReadInputTokens?: number;
  stopReason: string | null;
  durationMs?: number;
};

/** QStash가 재시도하면 안 되는 오류 (Anthropic 400·401, 생성 실패 등) */
export class NonRetryableJobError extends Error {
  readonly code = "non_retryable";
  readonly userMessage: string;
  readonly usageCalls: ErrorUsageCall[];

  constructor(message: string, userMessage?: string, opts?: { usageCalls?: ErrorUsageCall[] }) {
    super(message);
    this.name = "NonRetryableJobError";
    this.userMessage = userMessage ?? message;
    this.usageCalls = opts?.usageCalls ?? [];
  }
}

export function isNonRetryableJobError(err: unknown): err is NonRetryableJobError {
  return err instanceof NonRetryableJobError;
}

/** 429·5xx·스트림 끊김 → QStash 재시도 */
export class RetryableJobError extends Error {
  readonly code = "retryable";
  readonly httpStatus: number;
  usageCalls: ErrorUsageCall[];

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
