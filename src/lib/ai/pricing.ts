/**
 * Anthropic API 토큰 단가 (USD / 백만 토큰).
 * 출처: https://www.anthropic.com/pricing
 * (2026-11 기준 Sonnet/Haiku 공개 단가. 콘솔 표시용 추정.)
 */
export const ANTHROPIC_USD_PER_MTOK = {
  "claude-haiku-5-5": { input: 1.0, output: 5.0 },
  "claude-sonnet-5-5": { input: 3.0, output: 15.0 },
} as const;

export type PricedModel = keyof typeof ANTHROPIC_USD_PER_MTOK;

export function estimateUsd(args: {
  model: PricedModel;
  inputTokens: number;
  outputTokens: number;
}): number {
  const p = ANTHROPIC_USD_PER_MTOK[args.model];
  return (args.inputTokens * p.input + args.outputTokens * p.output) / 1_000_000;
}
