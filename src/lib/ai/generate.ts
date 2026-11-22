import type { ChartFacts } from "../saju/compute";
import type { IljuProfile } from "../saju/ilju";
import {
  CORE_INSIGHT_JSON_SCHEMA,
  formatValidationIssues,
  validateCoreInsight,
  type CoreValidationIssue,
} from "./core-schema";
import { NonRetryableJobError, RetryableJobError } from "./errors";
import { isMockAi, mockCoreInsight, mockSectionMarkdown } from "./mock";
import { postprocessSection } from "./postprocess";
import { buildCoreUserPrompt, buildSectionUserPrompt, SYSTEM_PROMPT } from "./prompts";
import type { SectionJob } from "./sections";
import { HAIKU_MODEL, SONNET_MODEL, type CoreInsight } from "./types";

const CALL_TIMEOUT_MS = 150_000;
/** CoreInsight(~36개월)용. 잘림 방지. structured output이라 여유만 둠 */
const CORE_MAX_TOKENS = 8192;
const SECTION_MAX_TOKENS = 8000;

/** 방식: Anthropic structured outputs (`output_config.format` json_schema) */
export const CORE_OUTPUT_MODE = "structured_outputs_json_schema" as const;

type AnthropicUsage = {
  input_tokens?: number;
  output_tokens?: number;
};

type AnthropicMessageResponse = {
  content?: { type: string; text?: string }[];
  stop_reason?: string | null;
  usage?: AnthropicUsage;
};

export type AnthropicCallResult = {
  text: string;
  stopReason: string | null;
  usage: { inputTokens: number | null; outputTokens: number | null };
  rawPrefix: string;
};

function isDevLog(): boolean {
  return process.env.NODE_ENV !== "production";
}

/** 로그용: 이름·생년월일 등 알려진 PII와 흔한 패턴 가림 */
export function redactForLog(text: string, secrets: string[] = []): string {
  let out = text;
  for (const s of secrets) {
    if (!s || s.length < 2) continue;
    out = out.split(s).join("[REDACTED]");
  }
  out = out.replace(/\b\d{4}[-./]\d{1,2}[-./]\d{1,2}\b/g, "[DATE]");
  out = out.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[EMAIL]");
  return out;
}

function logCoreDebug(payload: Record<string, unknown>) {
  if (!isDevLog()) return;
  console.log("core insight debug", payload);
}

async function anthropicMessages(args: {
  model: string;
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxTokens: number;
  structuredCore?: boolean;
}): Promise<AnthropicCallResult> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY missing");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CALL_TIMEOUT_MS);
  try {
    const body: Record<string, unknown> = {
      model: args.model,
      max_tokens: args.maxTokens,
      system: [
        {
          type: "text",
          text: args.system,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: args.messages,
    };
    if (args.structuredCore) {
      body.output_config = {
        format: {
          type: "json_schema",
          schema: CORE_INSIGHT_JSON_SCHEMA,
        },
      };
    }

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const status = res.status;
      const msg = `anthropic ${status}: ${errText.slice(0, 200)}`;
      if (status === 429 || status >= 500) {
        throw new RetryableJobError(msg, status);
      }
      throw new NonRetryableJobError(msg, `AI 호출 실패 (${status})`);
    }

    const data = (await res.json()) as AnthropicMessageResponse;
    const text = data.content?.find((c) => c.type === "text")?.text ?? "";
    return {
      text,
      stopReason: data.stop_reason ?? null,
      usage: {
        inputTokens: data.usage?.input_tokens ?? null,
        outputTokens: data.usage?.output_tokens ?? null,
      },
      rawPrefix: text.slice(0, 400),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** 테스트·디버그용: 원문 → CoreInsight 검증 */
export function parseAndValidateCore(
  raw: string,
): { ok: true; value: CoreInsight } | { ok: false; issues: CoreValidationIssue[]; parsed: unknown } {
  const trimmed = raw.trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (e) {
    const reason = e instanceof Error ? e.message : "json parse error";
    return {
      ok: false,
      issues: [{ path: "", reason: `JSON parse failed: ${reason}` }],
      parsed: null,
    };
  }
  const result = validateCoreInsight(parsed);
  if (!result.ok) return { ok: false, issues: result.issues, parsed };
  return { ok: true, value: result.value };
}

function coreSystemPrompt(): string {
  return [
    SYSTEM_PROMPT,
    "",
    "[1단계 CoreInsight 전용]",
    "마크다운이 아니라 CoreInsight JSON만 스키마에 맞게 채워라.",
    "months는 정확히 36개(복기·신년·다음 해 × 12개월). line은 40자 이내.",
    "yearThemes는 정확히 3개. keywords는 정확히 3개.",
    "설명 문장·코드펜스 금지.",
  ].join("\n");
}

export async function generateCore(args: {
  chart: ChartFacts;
  ilju: IljuProfile;
  previewText: string;
}): Promise<{ core: CoreInsight; durationMs: number }> {
  const started = Date.now();
  if (isMockAi()) {
    const core = await mockCoreInsight(args.chart);
    return { core, durationMs: Date.now() - started };
  }

  const secrets = [args.chart.name].filter(Boolean);
  const user = [
    buildCoreUserPrompt(args.chart, args.ilju, args.previewText),
    "",
    "months[].line·oneLine은 짧게. 출력은 structured JSON만.",
  ].join("\n");

  const first = await anthropicMessages({
    model: HAIKU_MODEL,
    system: coreSystemPrompt(),
    messages: [{ role: "user", content: user }],
    maxTokens: CORE_MAX_TOKENS,
    structuredCore: true,
  });

  logCoreDebug({
    phase: "first",
    stop_reason: first.stopReason,
    input_tokens: first.usage.inputTokens,
    output_tokens: first.usage.outputTokens,
    raw_prefix: redactForLog(first.rawPrefix, secrets),
  });

  if (first.stopReason === "max_tokens") {
    logCoreDebug({ phase: "first", issue: "truncated_by_max_tokens" });
  }

  let validated = parseAndValidateCore(first.text);
  if (validated.ok) {
    return { core: validated.value, durationMs: Date.now() - started };
  }

  logCoreDebug({
    phase: "first_validation_failed",
    issues: validated.issues,
    stop_reason: first.stopReason,
    input_tokens: first.usage.inputTokens,
    output_tokens: first.usage.outputTokens,
    raw_prefix: redactForLog(first.rawPrefix, secrets),
  });

  // 검증 실패 → 오류를 모델에게 돌려 1회만 재작성
  const repairUser = [
    "이전 CoreInsight가 스키마 검증에 실패했다. 아래 오류만 고쳐서 올바른 CoreInsight JSON을 다시 내라.",
    "검증 실패:",
    formatValidationIssues(validated.issues),
    "",
    "이전 출력(참고):",
    redactForLog(first.text.slice(0, 6000), secrets),
    "",
    "원래 입력 요약 규칙: months 36개, yearThemes 3, keywords 3, line 짧게.",
  ].join("\n");

  const second = await anthropicMessages({
    model: HAIKU_MODEL,
    system: coreSystemPrompt(),
    messages: [
      { role: "user", content: user },
      { role: "assistant", content: first.text || "{}" },
      { role: "user", content: repairUser },
    ],
    maxTokens: CORE_MAX_TOKENS,
    structuredCore: true,
  });

  logCoreDebug({
    phase: "repair",
    stop_reason: second.stopReason,
    input_tokens: second.usage.inputTokens,
    output_tokens: second.usage.outputTokens,
    raw_prefix: redactForLog(second.rawPrefix, secrets),
  });

  validated = parseAndValidateCore(second.text);
  if (validated.ok) {
    return { core: validated.value, durationMs: Date.now() - started };
  }

  logCoreDebug({
    phase: "repair_validation_failed",
    issues: validated.issues,
    stop_reason: second.stopReason,
    raw_prefix: redactForLog(second.rawPrefix, secrets),
  });

  const detail = formatValidationIssues(validated.issues);
  throw new NonRetryableJobError(
    `invalid CoreInsight after repair: ${detail}`,
    `핵심 해석 JSON 검증 실패: ${detail.slice(0, 200)}`,
  );
}

export async function generateSection(args: {
  chart: ChartFacts;
  core: CoreInsight;
  ilju: IljuProfile;
  previewText: string;
  job: SectionJob;
}): Promise<{ markdown: string; durationMs: number }> {
  const started = Date.now();
  let markdown: string;
  if (isMockAi()) {
    markdown = await mockSectionMarkdown(args.chart, args.job);
  } else {
    const user = buildSectionUserPrompt(args);
    const result = await anthropicMessages({
      model: SONNET_MODEL,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: user }],
      maxTokens: SECTION_MAX_TOKENS,
    });
    markdown = result.text;
    if (!markdown.trim()) {
      throw new NonRetryableJobError("anthropic empty section", "본문 생성 결과가 비어 있어");
    }
  }
  markdown = postprocessSection(markdown, args.chart.age);
  return { markdown, durationMs: Date.now() - started };
}
