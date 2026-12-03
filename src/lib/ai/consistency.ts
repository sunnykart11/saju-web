/**
 * 일관성 검수 호출기(Haiku, thinking 꺼짐) + 발송 직전 실행기.
 * 검수 로직은 report/consistency-review.ts. 여기는 API 호출·원장 기록·저장만 맡는다.
 * 실패·시간 초과면 원문을 유지하고 원장에 사유를 남긴다(발송은 막지 않는다).
 */
import { anthropicMessages } from "./generate";
import { estimateUsd } from "./pricing";
import { HAIKU_MODEL, SONNET_MODEL } from "./types";
import { runConsistencyReview, type ReviewCall, type ReviewOutcome } from "../report/consistency-review";
import { polishMonthBlocks, type PolishOutcome } from "../report/month-polish";
import type { ChartFacts } from "../saju/compute";

export const haikuReviewCall: ReviewCall = async ({ system, user, maxTokens, jsonSchema }) => {
  // 튜닝용: REVIEW_MODEL로 모델을 바꿔 비교할 수 있다(운영 기본은 Haiku)
  const model = process.env.REVIEW_MODEL === "sonnet" ? SONNET_MODEL : HAIKU_MODEL;
  const r = await anthropicMessages({ model, system, messages: [{ role: "user", content: user }], maxTokens: model === SONNET_MODEL ? maxTokens + 4000 : maxTokens, role: model === SONNET_MODEL ? "section" : "core", jsonSchema });
  return {
    text: r.text,
    inputTokens: r.usage.inputTokens,
    outputTokens: r.usage.outputTokens,
    cacheCreationInputTokens: r.usage.cacheCreationInputTokens,
    cacheReadInputTokens: r.usage.cacheReadInputTokens,
    stopReason: r.stopReason,
  };
};

/** 호출 목록의 추정 비용(USD) */
export function reviewCostUsd(calls: { inputTokens: number | null; outputTokens: number | null }[]): number {
  return calls.reduce((s, c) => s + estimateUsd({ model: process.env.REVIEW_MODEL === "sonnet" ? SONNET_MODEL : HAIKU_MODEL, inputTokens: c.inputTokens ?? 0, outputTokens: c.outputTokens ?? 0 }), 0);
}

/** 리포트당 추가 비용 경고선(USD) */
export const REVIEW_COST_ALERT_USD = 0.05;

export type ReviewRun = ReviewOutcome & { ms: number; costUsd: number; polish?: Pick<PolishOutcome, "rewritten" | "rejected" | "status"> };

/**
 * 발송 직전 실행: {잡 id: 본문}을 받아 ① 열두 달 문장 다듬기(3단계) ② 일관성 검수·다시 쓰기(2단계).
 * 어떤 실패도 던지지 않고, 실패·시간 초과면 원문을 유지한다.
 */
export async function reviewReportBeforeSend(args: { chart: ChartFacts; core?: { questionTiming?: string }; sections: Record<string, string> }): Promise<ReviewRun> {
  const t0 = Date.now();
  const timeoutMs = 55_000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });
  const work = (async (): Promise<ReviewRun> => {
    const updated: Record<string, string> = {};
    let sections = args.sections;
    let polish: PolishOutcome | undefined;
    if (sections.threeYears) {
      polish = await polishMonthBlocks({ chart: args.chart, core: args.core, threeYears: sections.threeYears, call: haikuReviewCall });
      if (polish.updated) {
        sections = { ...sections, threeYears: polish.updated };
        updated.threeYears = polish.updated;
      }
    }
    const review = await runConsistencyReview({ chart: args.chart, core: args.core, sections, call: haikuReviewCall, timeoutMs: 30_000 });
    const calls = [...(polish?.calls ?? []), ...review.calls];
    return { ...review, updated: { ...updated, ...review.updated }, calls, ms: Date.now() - t0, costUsd: reviewCostUsd(calls), polish: polish ? { rewritten: polish.rewritten, rejected: polish.rejected, status: polish.status } : undefined };
  })();
  const res = await Promise.race([work, timeout]);
  if (timer) clearTimeout(timer);
  // 제한 시간으로 끝났으면 나중에 끝나는 결과는 버린다(원문 유지)
  if (res === "timeout") return { updated: {}, issues: [], rewrites: [], calls: [], status: "timeout", ms: Date.now() - t0, costUsd: 0 };
  return res;
}
