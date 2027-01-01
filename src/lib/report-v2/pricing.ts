/**
 * Anthropic API 토큰 단가 (USD / 백만 토큰).
 * 출처: https://platform.claude.com/docs/en/about-claude/pricing (2026-11-26 사용자가 공식 가격표로 확인)
 * - Sonnet 5.5: 입력 $2 · 출력 $10 · 5분 캐시 쓰기 $2.50 · 캐시 읽기 $0.10
 * - Haiku 5.5(프롬프트 10만 토큰 이하): 입력 $0.10 · 출력 $0.50 · 5분 캐시 쓰기 $0.125 · 캐시 읽기 $0.01
 *   (10만 토큰 초과 구간은 가격이 달라지지만 이 앱의 Haiku 호출은 모두 그 이하)
 * - Opus 5.6 · Opus 5.5(제자 답변, 2027-01-01): 입력 $4 · 출력 $20 · 5분 캐시 쓰기 $5 · 캐시 읽기 $0.20
 * - Opus 5 · Opus 4.8(Opus 5.6이 거절했을 때 서버가 대신 쓸 수 있는 모델): 입력 $5 · 출력 $25 · 5분 캐시 쓰기 $6.25 · 캐시 읽기 $0.50
 *
 * 공식 문서상 input_tokens는 "마지막 캐시 지점 뒤의 토큰"만이라, 총 입력은
 * input_tokens + cache_creation_input_tokens + cache_read_input_tokens 이다.
 */
const ANTHROPIC_USD_PER_MTOK = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  "claude-sonnet-5-5": { input: 2.0, output: 10.0, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-opus-5-6": { input: 4.0, output: 20.0, cacheWrite: 5.0, cacheRead: 0.2 },
  "claude-opus-5-5": { input: 4.0, output: 20.0, cacheWrite: 5.0, cacheRead: 0.2 },
  "claude-opus-5": { input: 5.0, output: 25.0, cacheWrite: 6.25, cacheRead: 0.5 },
  "claude-opus-4-8": { input: 5.0, output: 25.0, cacheWrite: 6.25, cacheRead: 0.5 },
} as const;

type PricedModel = keyof typeof ANTHROPIC_USD_PER_MTOK;

/** 표에 없는 모델(서버 쪽 대체 모델 등)은 Sonnet 5.5 단가로 어림한다 */
function priceOf(model: string): (typeof ANTHROPIC_USD_PER_MTOK)[PricedModel] {
  return model in ANTHROPIC_USD_PER_MTOK ? ANTHROPIC_USD_PER_MTOK[model as PricedModel] : ANTHROPIC_USD_PER_MTOK["claude-sonnet-5-5"];
}

export function estimateUsd(args: {
  model: string;
  /** 캐시 지점 뒤 일반 입력 토큰(응답의 input_tokens) */
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens?: number;
  cacheReadInputTokens?: number;
}): number {
  const p = priceOf(args.model);
  return (
    (args.inputTokens * p.input +
      args.outputTokens * p.output +
      (args.cacheCreationInputTokens ?? 0) * p.cacheWrite +
      (args.cacheReadInputTokens ?? 0) * p.cacheRead) /
    1_000_000
  );
}
