/**
 * 리포트 생성: 명식 데이터 표 → 1단계 뼈대(작은 JSON) → 2단계 본문 A·B·C 동시 호출 → 합친 JSON.
 * 네 호출 모두 같은 시스템 프롬프트 + 공통 앞부분(명식표·첫마디)을 받는다(캐시 지점은 두지 않는다).
 * 실패한 호출(JSON 깨짐·형식 안 맞음)만 1번 다시 부르고, 그래도 안 되면 생성 실패(GenerationFailedError, 자동 환불 대상).
 * 받은 문장은 고치지 않는다.
 */
import type { ChartFacts } from "../saju/compute";
import { reportModel, streamReport, type StreamResult } from "./client";
import { NonRetryableJobError } from "./errors";
import { isMockAi, mockReportContent } from "./mock";
import type { PartId } from "./outline";
import { buildSharedContext, partInstruction, SKELETON_INSTRUCTION, SYSTEM_PROMPT } from "./prompt";
import { buildPartSchema, buildSkeletonSchema, validatePart, validateSkeleton } from "./schema";
import { assemble } from "./assemble";
import type { PartA, PartB, PartC, ReportContent, Skeleton } from "./types";

export type UsageCall = {
  /** skeleton·A·B·C, 다시 부른 호출은 뒤에 -retry */
  phase: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
  stopReason: string | null;
  durationMs: number;
};

export class GenerationFailedError extends NonRetryableJobError {
  constructor(reason: string, calls: UsageCall[]) {
    super(`generation failed: ${reason}`, "리포트를 만들지 못했어", { usageCalls: calls });
    this.name = "GenerationFailedError";
  }
}

/** 진행 단계: 뼈대 1 + 본문 3 */
export const PROGRESS_TOTAL = 4;

export type StreamFn = typeof streamReport;

const MAX_TOKENS: Record<"skeleton" | PartId, number> = { skeleton: 8000, A: 32000, B: 32000, C: 32000 };

/** 본문 호출에 넘기는 뼈대: 분야별 좋은 달·조심 달에서 결제일이 든 달보다 이전 달을 뺀다(뼈대 결과를 걸러 넘길 뿐, 본문은 고치지 않는다) */
export function skeletonForParts(chart: ChartFacts, skeleton: Skeleton): Skeleton {
  const main = chart.yearRoles.main;
  const payYm = chart.asOf.slice(0, 7);
  const keep = (m: number) => `${main}-${String(m).padStart(2, "0")}` >= payYm;
  return { ...skeleton, fieldMonths: skeleton.fieldMonths.map((f) => ({ ...f, good: f.good.filter(keep), caution: f.caution.filter(keep) })) };
}

export async function generateReport(
  chart: ChartFacts,
  opts: { onProgress?: (done: number, total: number) => void | Promise<void>; today?: Date; stream?: StreamFn } = {},
): Promise<{ content: ReportContent; calls: UsageCall[]; model: string }> {
  if (isMockAi()) {
    await new Promise((r) => setTimeout(r, 1500));
    await opts.onProgress?.(PROGRESS_TOTAL, PROGRESS_TOTAL);
    return { content: mockReportContent(chart), calls: [], model: "mock" };
  }
  const stream = opts.stream ?? streamReport;
  const context = buildSharedContext(chart, opts.today);
  const calls: UsageCall[] = [];

  /** 한 호출: JSON이 깨졌거나 형식이 안 맞으면 1번만 다시 부른다 */
  async function call<T>(name: "skeleton" | PartId, user: string, schema: Record<string, unknown>, validate: (v: unknown) => string[]): Promise<T> {
    let reason = "";
    for (const attempt of [0, 1]) {
      let res: StreamResult;
      try {
        res = await stream({ system: SYSTEM_PROMPT, context, user, schema, maxTokens: MAX_TOKENS[name] });
      } catch (e) {
        // 네트워크·5xx 같은 오류는 그대로 올려 QStash가 작업을 다시 돌리게 한다(원장에는 지금까지의 호출을 남긴다)
        if (e && typeof e === "object") (e as { usageCalls?: UsageCall[] }).usageCalls = calls;
        throw e;
      }
      calls.push({ phase: attempt ? `${name}-retry` : name, model: res.model, ...res.usage, stopReason: res.stopReason, durationMs: res.durationMs });
      if (res.stopReason === "refusal" || res.stopReason === "max_tokens") reason = `${name}: ${res.stopReason}`;
      else {
        try {
          const parsed = JSON.parse(res.text) as T;
          const issues = validate(parsed);
          if (!issues.length) return parsed;
          reason = `${name} shape: ${issues.slice(0, 5).join(",")}`;
        } catch {
          reason = `${name}: invalid json`;
        }
      }
      console.log("report generate call failed", name, attempt ? "retry" : "first", reason);
    }
    throw new GenerationFailedError(reason, calls);
  }

  const skeleton = await call<Skeleton>("skeleton", SKELETON_INSTRUCTION, buildSkeletonSchema(chart), validateSkeleton);
  let done = 1;
  await opts.onProgress?.(done, PROGRESS_TOTAL);
  const skeletonJson = JSON.stringify(skeletonForParts(chart, skeleton));
  const parts = (["A", "B", "C"] as const).map((p) =>
    call(p, partInstruction(chart, p, skeletonJson), buildPartSchema(chart, p), (v) => validatePart(chart, p, v)).then(async (r) => {
      done += 1;
      await opts.onProgress?.(done, PROGRESS_TOTAL);
      return r;
    }),
  );
  // 하나가 실패해도 나머지 호출이 끝날 때까지 기다려 원장에 모두 남긴다
  const settled = await Promise.allSettled(parts);
  const failed = settled.find((s) => s.status === "rejected");
  if (failed) {
    const err = (failed as PromiseRejectedResult).reason;
    if (err && typeof err === "object") (err as { usageCalls?: UsageCall[] }).usageCalls = calls;
    throw err;
  }
  const [a, b, c] = settled.map((s) => (s as PromiseFulfilledResult<unknown>).value) as [PartA, PartB, PartC];
  return { content: assemble(skeleton, a, b, c), calls, model: calls[0]?.model ?? reportModel() };
}

export { reportModel };
