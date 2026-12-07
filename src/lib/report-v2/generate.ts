/**
 * 리포트 생성: 명식 데이터 표 → 프롬프트 → AI 1회 호출(스트리밍, 구조화 출력) → JSON.
 * JSON이 깨졌거나 화면에 끼울 수 없는 형식이면 1회만 다시 부른다. 그래도 안 되면 생성 실패(GenerationFailedError, 자동 환불 대상).
 * 받은 문장은 고치지 않는다.
 */
import type { ChartFacts } from "../saju/compute";
import { reportModel, streamReport, type StreamResult } from "./client";
import { NonRetryableJobError } from "./errors";
import { isMockAi, mockReportContent } from "./mock";
import { buildUserPrompt, SYSTEM_PROMPT } from "./prompt";
import { buildReportSchema, validateContent } from "./schema";
import type { ReportContent } from "./types";

export type UsageCall = {
  phase: "primary" | "retry";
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

/** 받는 중인 JSON에서 끝난 장 수(진행률). 장 키가 나타난 개수로 센다 */
export const PROGRESS_KEYS = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetter"] as const;
export function progressOf(textSoFar: string): number {
  return PROGRESS_KEYS.filter((k) => textSoFar.includes(`"${k}"`)).length;
}

export type StreamFn = typeof streamReport;

export async function generateReport(
  chart: ChartFacts,
  opts: { onProgress?: (done: number, total: number) => void | Promise<void>; today?: Date; stream?: StreamFn } = {},
): Promise<{ content: ReportContent; calls: UsageCall[]; model: string }> {
  if (isMockAi()) {
    await new Promise((r) => setTimeout(r, 1500));
    await opts.onProgress?.(PROGRESS_KEYS.length, PROGRESS_KEYS.length);
    return { content: mockReportContent(chart), calls: [], model: "mock" };
  }
  const system = SYSTEM_PROMPT;
  const user = buildUserPrompt(chart, opts.today);
  const schema = buildReportSchema(chart);
  const stream = opts.stream ?? streamReport;
  const calls: UsageCall[] = [];
  let lastReason = "";
  for (const phase of ["primary", "retry"] as const) {
    let res: StreamResult;
    try {
      res = await stream({
        system,
        user,
        schema,
        onProgress: (t) => opts.onProgress?.(progressOf(t), PROGRESS_KEYS.length),
      });
    } catch (e) {
      // 네트워크·5xx 같은 오류는 그대로 올려 QStash가 작업을 다시 돌리게 한다(원장에는 지금까지의 호출만 남는다)
      if (e && typeof e === "object") (e as { usageCalls?: UsageCall[] }).usageCalls = calls;
      throw e;
    }
    calls.push({ phase, model: res.model, ...res.usage, stopReason: res.stopReason, durationMs: res.durationMs });
    if (res.stopReason === "refusal") lastReason = "refusal";
    else if (res.stopReason === "max_tokens") lastReason = "max_tokens";
    else {
      try {
        const parsed = JSON.parse(res.text) as ReportContent;
        const issues = validateContent(chart, parsed);
        if (!issues.length) return { content: parsed, calls, model: res.model };
        lastReason = `shape: ${issues.slice(0, 5).join(",")}`;
      } catch {
        lastReason = "invalid json";
      }
    }
    console.log("report generate attempt failed", phase, lastReason);
  }
  throw new GenerationFailedError(lastReason, calls);
}

export { reportModel };
