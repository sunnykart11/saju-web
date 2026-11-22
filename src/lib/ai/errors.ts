/** QStash가 재시도하면 안 되는 오류 (Anthropic 400·401 등) */
export class NonRetryableJobError extends Error {
  readonly code = "non_retryable";
  readonly userMessage: string;

  constructor(message: string, userMessage?: string) {
    super(message);
    this.name = "NonRetryableJobError";
    this.userMessage = userMessage ?? message;
  }
}

export function isNonRetryableJobError(err: unknown): err is NonRetryableJobError {
  return err instanceof NonRetryableJobError;
}

/** 빈 응답·검증 실패·429·5xx 등 → QStash 재시도 */
export class RetryableJobError extends Error {
  readonly code = "retryable";
  readonly httpStatus: number;

  constructor(message: string, httpStatus: number) {
    super(message);
    this.name = "RetryableJobError";
    this.httpStatus = httpStatus;
  }
}

export function isRetryableJobError(err: unknown): err is RetryableJobError {
  return err instanceof RetryableJobError;
}
