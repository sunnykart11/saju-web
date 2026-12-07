import { ageYearMapOf } from "../saju/age";
import { ensureSectionHeadings } from "./code-fixes";
import { countFactsOf } from "../report/core-traits";
import { deadlineOkMonthsOf } from "../report/month-policy";
import { yearClausesForJob } from "../report/year-clauses";
import { sectionTitle } from "../saju/preview";
import { mergeEvidenceLines, replaceAnswerEvidence, replaceMyeongsikEvidence } from "../report/evidence-lines";
import type { ChartFacts } from "../saju/compute";
import { getIljuProfile, type IljuProfile } from "../saju/ilju";
import { dayElementWord } from "../report/typos";
import {
  CORE_INSIGHT_JSON_SCHEMA,
  formatValidationIssues,
  validateCoreInsight,
  type CoreValidationIssue,
} from "./core-schema";
import {
  CORE_EFFORT,
  CORE_THINKING,
  SECTION_EFFORT,
  SECTION_THINKING,
} from "./anthropic-thinking";
import { NonRetryableJobError, RetryableJobError } from "./errors";
import { isMockAi, mockCoreInsight, mockSectionMarkdown, mockThreeYearsData, mockThreeYearsDelay } from "./mock";
import { injectFactBlocks } from "../report/facts";
import {
  assembleThreeYears,
  THREE_YEARS_JSON_SCHEMA,
  validateThreeYears,
} from "../report/three-years";
import { mainYearMonthYms } from "../report/facts";
import { deduplicateNearSentences, deduplicateSentences, postprocessSection } from "./postprocess";
import {
  buildCoreUserPrompt,
  buildSectionContinuePrompt,
  buildSectionUserPrompt,
  SYSTEM_PROMPT,
} from "./prompts";
import type { SectionJob } from "./sections";
import { SECTION_CONTINUE_MAX_TOKENS, sectionMaxTokens } from "./sections";
import {
  applySentenceRewrites,
  buildStyleRewriteUserPrompt,
  type RewriteContext,
  collectCorrectableSentences,
  hasCorrectableIssues,
  parseStyleRewriteResponse,
  type StyleRewrite,
} from "./style-rewrite";
import { pastOnlyYmsOf, plainYmsOf, sanitizeCoreMonthConflicts } from "../saju/month-scores";
import { HAIKU_MODEL, SONNET_MODEL, type CoreInsight } from "./types";
import { restoreCandidates, restoreDeletedSentences } from "../report/restore";
import { finalizeSentenceFixes } from "../report/sentence-repair";

const RESTORE_SYSTEM = "너는 한국어 운세 리포트의 문장 하나를 고쳐 쓰는 교정자다. 반말을 유지하고, 한 문장만, 설명 없이 출력한다. 숫자·연도·나이는 바꾸지 않는다.";

/**
 * 본문 장 모델.
 * 기본·운영: PRD Sonnet. 개발에서만 DEV_SECTION_MODEL=claude-haiku-5-5(또는 haiku)로 Haiku 가능.
 * production에서는 환경변수를 무시한다.
 */
export function resolveSectionModel(opts?: {
  nodeEnv?: string;
  devSectionModel?: string;
}): typeof HAIKU_MODEL | typeof SONNET_MODEL {
  const nodeEnv = opts?.nodeEnv ?? process.env.NODE_ENV;
  if (nodeEnv === "production") return SONNET_MODEL;
  const raw = (opts?.devSectionModel ?? process.env.DEV_SECTION_MODEL ?? "")
    .trim()
    .toLowerCase();
  if (raw === HAIKU_MODEL || raw === "haiku" || raw === "claude-haiku-5-5") {
    return HAIKU_MODEL;
  }
  return SONNET_MODEL;
}

/** months·usefulElement·개운은 코드 고정값으로 덮어쓰고, 추천/주의 달 충돌을 제거한다 */
function finalizeCoreInsight(chart: ChartFacts, core: CoreInsight): CoreInsight {
  const sanitized = sanitizeCoreMonthConflicts(chart, core);
  return {
    ...sanitized,
    usefulElement: chart.usefulElement,
    luckyColor: chart.gaewoon.colors[0] ?? sanitized.luckyColor,
    luckyNumber: chart.gaewoon.numbers[0] ?? sanitized.luckyNumber,
    luckyDirection: chart.gaewoon.directions[0] ?? sanitized.luckyDirection,
  };
}

const STYLE_REWRITE_MAX_TOKENS = 2048;
const STYLE_REWRITE_SYSTEM =
  "문장 규칙 교정만 한다. JSON만 응답한다. 근거 줄·제목은 건드리지 않는다.";

const CALL_TIMEOUT_MS = 150_000;
/** months에 line 없음 → 출력 목표 ~2k 토큰. 여유만 둠 */
const CORE_MAX_TOKENS = 4096;

/** 방식: Anthropic structured outputs (`output_config.format` json_schema) */
export const CORE_OUTPUT_MODE = "structured_outputs_json_schema" as const;

/**
 * 빈 섹션 판정(코드 그대로):
 * `content`에서 `type === "text"`인 첫 블록의 `text`를 취하고(`?? ""`),
 * 그 문자열이 `trim()` 후 빈 문자열이면 빈 응답.
 * text 블록이 없거나 text가 없거나 공백만이면 해당.
 */
export const EMPTY_SECTION_CONDITION =
  'content.find(c => c.type === "text")?.text ?? "" 가 trim() 후 빈 문자열';

type AnthropicUsage = {
  input_tokens?: number;
  output_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
};

type AnthropicContentBlock = {
  type: string;
  text?: string;
  thinking?: string;
  signature?: string;
};

type AnthropicMessageResponse = {
  content?: AnthropicContentBlock[];
  stop_reason?: string | null;
  usage?: AnthropicUsage;
};

export type AnthropicCallResult = {
  text: string;
  stopReason: string | null;
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    /** 캐시에 새로 쓴 입력 토큰 (cache_creation_input_tokens) */
    cacheCreationInputTokens: number | null;
    /** 캐시에서 읽은 입력 토큰 (cache_read_input_tokens) */
    cacheReadInputTokens: number | null;
  };
  contentBlockTypes: string[];
  /** type별 블록 수 (thinking/text 등) */
  contentBlockCounts: Record<string, number>;
  /** text 블록만 이어 붙인 글자 수(공백·마크다운 포함) */
  rawTextChars: number;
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

function logSectionEmpty(payload: Record<string, unknown>) {
  if (!isDevLog()) return;
  console.log("section empty response", payload);
}

export async function anthropicMessages(args: {
  model: string;
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxTokens: number;
  /** core = Haiku disabled / section = Sonnet between_tools */
  role: "core" | "section";
  structuredCore?: boolean;
  /** 임의 JSON 스키마(structured outputs). structuredCore보다 우선 */
  jsonSchema?: object;
}): Promise<AnthropicCallResult> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY missing");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CALL_TIMEOUT_MS);
  try {
    const thinking = args.role === "core" ? CORE_THINKING : SECTION_THINKING;
    const effort = args.role === "core" ? CORE_EFFORT : SECTION_EFFORT;
    const outputConfig: Record<string, unknown> = { effort };
    if (args.jsonSchema) {
      outputConfig.format = { type: "json_schema", schema: args.jsonSchema };
    } else if (args.structuredCore) {
      outputConfig.format = {
        type: "json_schema",
        schema: CORE_INSIGHT_JSON_SCHEMA,
      };
    }

    const body: Record<string, unknown> = {
      model: args.model,
      max_tokens: args.maxTokens,
      thinking,
      output_config: outputConfig,
      system: [
        {
          type: "text",
          text: args.system,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: args.messages,
    };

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
      // 400·401만 재시도 불가 (크레딧·인증 등)
      if (status === 400 || status === 401) {
        throw new NonRetryableJobError(msg, `AI 호출 실패 (${status})`);
      }
      throw new RetryableJobError(msg, status);
    }

    const data = (await res.json()) as AnthropicMessageResponse;
    const blocks = data.content ?? [];
    const textParts = blocks.filter((c) => c.type === "text").map((c) => c.text ?? "");
    const text = textParts.join("\n");
    const contentBlockCounts: Record<string, number> = {};
    for (const b of blocks) {
      contentBlockCounts[b.type] = (contentBlockCounts[b.type] ?? 0) + 1;
    }
    return {
      text,
      stopReason: data.stop_reason ?? null,
      usage: {
        inputTokens: data.usage?.input_tokens ?? null,
        outputTokens: data.usage?.output_tokens ?? null,
        cacheCreationInputTokens: data.usage?.cache_creation_input_tokens ?? null,
        cacheReadInputTokens: data.usage?.cache_read_input_tokens ?? null,
      },
      contentBlockTypes: blocks.map((c) => c.type),
      contentBlockCounts,
      rawTextChars: text.length,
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
    "[1단계 핵심 결론 전용]",
    "마크다운이 아니라 CoreInsight JSON만 스키마에 맞게 채워라.",
    "months는 프롬프트에 준 월별 흐름 목록을 그대로 복사 (ym·tag·grade). 숫자 점수·별점 넣지 마.",
    "usefulElement는 사주 데이터의 usefulElement를 그대로 써라.",
    "yearThemes는 정확히 2개. keywords는 정확히 3개. questionTiming 한 줄 필수.",
    "설명 문장·코드펜스 금지.",
  ].join("\n");
}

export type UsageCallMeta = {
  phase: "primary" | "continue" | "repair" | "rewrite";
  /** 비용 집계용. 없으면 jobId/phase로 추론 */
  model?: typeof HAIKU_MODEL | typeof SONNET_MODEL;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheCreationInputTokens?: number | null;
  cacheReadInputTokens?: number | null;
  stopReason: string | null;
};

export type GenerateMeta = {
  durationMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  stopReason: string | null;
  /** 실패·잘림·이어쓰기 포함 모든 API 호출 */
  calls: UsageCallMeta[];
  continued: boolean;
  /** 모델 text 블록 합(후처리 전) */
  rawCharCount: number;
  contentBlockCounts: Record<string, number>;
};

export async function generateCore(args: {
  chart: ChartFacts;
  ilju: IljuProfile;
  previewText: string;
}): Promise<{ core: CoreInsight } & GenerateMeta> {
  const started = Date.now();
  if (isMockAi()) {
    const core = finalizeCoreInsight(args.chart, await mockCoreInsight(args.chart));
    return {
      core,
      durationMs: Date.now() - started,
      inputTokens: null,
      outputTokens: null,
      stopReason: "end_turn",
      calls: [],
      continued: false,
      rawCharCount: 0,
      contentBlockCounts: {},
    };
  }

  const secrets = [args.chart.name].filter(Boolean);
  const user = [
    buildCoreUserPrompt(args.chart, args.ilju, args.previewText),
    "",
    "months는 ym·tag·grade만(숫자 점수 금지). line 넣지 마. oneLine은 짧게(월·날짜·시기는 쓰지 마, 코드가 정한다). oneLine은 반말 해체(~야/~해/~어)로 끝내고 '~다'로 끝내지 마. 출력은 structured JSON만.",
  ].join("\n");

  const first = await anthropicMessages({
    model: HAIKU_MODEL,
    system: coreSystemPrompt(),
    messages: [{ role: "user", content: user }],
    maxTokens: CORE_MAX_TOKENS,
    role: "core",
    structuredCore: true,
  });

  logCoreDebug({
    phase: "first",
    stop_reason: first.stopReason,
    input_tokens: first.usage.inputTokens,
    output_tokens: first.usage.outputTokens,
    raw_prefix: redactForLog(first.rawPrefix, secrets),
  });

  const coreCalls: UsageCallMeta[] = [
    {
      phase: "primary",
      model: HAIKU_MODEL,
      inputTokens: first.usage.inputTokens,
      outputTokens: first.usage.outputTokens,
      cacheCreationInputTokens: first.usage.cacheCreationInputTokens,
      cacheReadInputTokens: first.usage.cacheReadInputTokens,
      stopReason: first.stopReason,
    },
  ];

  if (first.stopReason === "max_tokens") {
    logCoreDebug({ phase: "first", issue: "truncated_by_max_tokens" });
    throw new RetryableJobError("anthropic core truncated by max_tokens", 500, coreCalls);
  }

  let validated = parseAndValidateCore(first.text);
  if (validated.ok) {
    return {
      core: finalizeCoreInsight(args.chart, validated.value),
      durationMs: Date.now() - started,
      inputTokens: first.usage.inputTokens,
      outputTokens: first.usage.outputTokens,
      stopReason: first.stopReason,
      calls: coreCalls,
      continued: false,
      rawCharCount: first.rawTextChars,
      contentBlockCounts: first.contentBlockCounts,
    };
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
    "규칙: months 24개(ym·tag·grade만, 점수 숫자·line 금지), yearThemes 2(year·keyword), keywords 3, questionTiming 필수.",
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
    role: "core",
    structuredCore: true,
  });

  logCoreDebug({
    phase: "repair",
    stop_reason: second.stopReason,
    input_tokens: second.usage.inputTokens,
    output_tokens: second.usage.outputTokens,
    raw_prefix: redactForLog(second.rawPrefix, secrets),
  });

  coreCalls.push({
    phase: "repair",
    model: HAIKU_MODEL,
    inputTokens: second.usage.inputTokens,
    outputTokens: second.usage.outputTokens,
    cacheCreationInputTokens: second.usage.cacheCreationInputTokens,
    cacheReadInputTokens: second.usage.cacheReadInputTokens,
    stopReason: second.stopReason,
  });

  if (second.stopReason === "max_tokens") {
    throw new RetryableJobError("anthropic core repair truncated by max_tokens", 500, coreCalls);
  }

  validated = parseAndValidateCore(second.text);
  if (validated.ok) {
    const totals = sumTokens(coreCalls);
    return {
      core: finalizeCoreInsight(args.chart, validated.value),
      durationMs: Date.now() - started,
      inputTokens: totals.inputTokens,
      outputTokens: totals.outputTokens,
      stopReason: second.stopReason,
      calls: coreCalls,
      continued: false,
      rawCharCount: second.rawTextChars,
      contentBlockCounts: {
        ...first.contentBlockCounts,
        ...Object.fromEntries(
          Object.entries(second.contentBlockCounts).map(([k, v]) => [
            k,
            (first.contentBlockCounts[k] ?? 0) + v,
          ]),
        ),
      },
    };
  }

  logCoreDebug({
    phase: "repair_validation_failed",
    issues: validated.issues,
    stop_reason: second.stopReason,
    raw_prefix: redactForLog(second.rawPrefix, secrets),
  });

  const detail = formatValidationIssues(validated.issues);
  // 검증 실패 → QStash 재시도 대상 (489 아님)
  throw new RetryableJobError(`invalid CoreInsight after repair: ${detail}`, 500, coreCalls);
}

function sumTokens(calls: UsageCallMeta[]): {
  inputTokens: number | null;
  outputTokens: number | null;
} {
  let inSum = 0;
  let outSum = 0;
  let anyIn = false;
  let anyOut = false;
  for (const c of calls) {
    if (c.inputTokens != null) {
      inSum += c.inputTokens;
      anyIn = true;
    }
    if (c.outputTokens != null) {
      outSum += c.outputTokens;
      anyOut = true;
    }
  }
  return {
    inputTokens: anyIn ? inSum : null,
    outputTokens: anyOut ? outSum : null,
  };
}

export async function generateSection(args: {
  chart: ChartFacts;
  core: CoreInsight;
  ilju: IljuProfile;
  previewText: string;
  job: SectionJob;
  /** 비교 실험용: Haiku 문장 교정을 건너뛴다(후처리 코드는 그대로) */
  skipRewrite?: boolean;
  /** 재생성: 직전 본문의 치명 오류 목록(프롬프트에 수정 지시로 붙는다) */
  regenNotes?: string[];
}): Promise<
  {
    markdown: string;
    /** 교정(style-rewrite) 전 원문 (dev 비교용) */
    rawBody: string;
    /** 후처리(삭제·치환) 전 원문 — dev 감사가 삭제된 문단을 찾는 데 쓴다 */
    originalBody: string;
    styleIssues: { kind: string; match: string; line: number }[];
    styleRewrites: StyleRewrite[];
  } & GenerateMeta
> {
  const started = Date.now();
  const calls: UsageCallMeta[] = [];
  let markdown: string;
  let stopReason: string | null = "end_turn";
  let continued = false;
  let rawCharCount = 0;
  let contentBlockCounts: Record<string, number> = {};

  const sectionModel = resolveSectionModel();
  const sanitizedCore = sanitizeCoreMonthConflicts(args.chart, args.core);
  /** threeYears는 JSON(structured output)으로 받아 코드가 마크다운으로 조립한다 */
  const isThreeYears = args.job.jobId === "threeYears";

  if (isMockAi()) {
    markdown = isThreeYears
      ? (await mockThreeYearsDelay(args.chart),
        assembleThreeYears(args.chart, sanitizedCore, mockThreeYearsData(args.chart)))
      : await mockSectionMarkdown(args.chart, args.job);
    rawCharCount = markdown.length;
  } else {
    const user = buildSectionUserPrompt(args);
    const result = await anthropicMessages({
      model: sectionModel,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: user }],
      maxTokens: sectionMaxTokens(args.job),
      ...(isThreeYears ? { jsonSchema: THREE_YEARS_JSON_SCHEMA } : {}),
      // Haiku 5.5는 thinking disabled(PRD 7-4)만 쓴다. between_tools는 Sonnet 전용 설정
      role: sectionModel === HAIKU_MODEL ? "core" : "section",
    });
    calls.push({
      phase: "primary",
      model: sectionModel,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      cacheCreationInputTokens: result.usage.cacheCreationInputTokens,
      cacheReadInputTokens: result.usage.cacheReadInputTokens,
      stopReason: result.stopReason,
    });
    markdown = result.text;
    stopReason = result.stopReason;
    rawCharCount = result.rawTextChars;
    contentBlockCounts = { ...result.contentBlockCounts };
    if (isDevLog()) {
      console.log("section response blocks", {
        jobId: args.job.jobId,
        model: sectionModel,
        phase: "primary",
        content_block_types: result.contentBlockTypes,
        content_block_counts: result.contentBlockCounts,
        raw_text_chars: result.rawTextChars,
        output_tokens: result.usage.outputTokens,
        stop_reason: result.stopReason,
      });
    }

    if (!markdown.trim() && result.stopReason !== "max_tokens") {
      logSectionEmpty({
        jobId: args.job.jobId,
        stop_reason: result.stopReason,
        output_tokens: result.usage.outputTokens,
        content_block_types: result.contentBlockTypes,
      });
      throw new RetryableJobError("anthropic empty section", 500, calls);
    }

    if (isThreeYears) {
      // JSON은 이어쓰기가 불가능하다. 잘리거나 형식이 틀리면 QStash 재시도(장 단위)
      if (result.stopReason === "max_tokens") {
        throw new RetryableJobError("anthropic threeYears truncated by max_tokens", 500, calls);
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(result.text);
      } catch {
        throw new RetryableJobError("anthropic threeYears invalid json", 500, calls);
      }
      const v = validateThreeYears(parsed, mainYearMonthYms(args.chart));
      if (!v.ok) throw new RetryableJobError(`anthropic threeYears invalid: ${v.reason}`, 500, calls);
      markdown = assembleThreeYears(args.chart, sanitizedCore, v.value);
    }

    if (!isThreeYears && result.stopReason === "max_tokens") {
      // 처음부터 재시도하지 않고, 잘린 본문을 이어 받아 1회만 마무리
      const cont = await anthropicMessages({
        model: sectionModel,
        system: SYSTEM_PROMPT,
        messages: [
          { role: "user", content: user },
          { role: "assistant", content: markdown || "(잘림)" },
          { role: "user", content: buildSectionContinuePrompt() },
        ],
        maxTokens: SECTION_CONTINUE_MAX_TOKENS,
        role: sectionModel === HAIKU_MODEL ? "core" : "section",
      });
      calls.push({
        phase: "continue",
        model: sectionModel,
        inputTokens: cont.usage.inputTokens,
        outputTokens: cont.usage.outputTokens,
        cacheCreationInputTokens: cont.usage.cacheCreationInputTokens,
        cacheReadInputTokens: cont.usage.cacheReadInputTokens,
        stopReason: cont.stopReason,
      });
      continued = true;
      rawCharCount += cont.rawTextChars;
      for (const [k, v] of Object.entries(cont.contentBlockCounts)) {
        contentBlockCounts[k] = (contentBlockCounts[k] ?? 0) + v;
      }
      if (isDevLog()) {
        console.log("section response blocks", {
          jobId: args.job.jobId,
          phase: "continue",
          content_block_types: cont.contentBlockTypes,
          content_block_counts: cont.contentBlockCounts,
          raw_text_chars: cont.rawTextChars,
          output_tokens: cont.usage.outputTokens,
          stop_reason: cont.stopReason,
        });
      }

      if (cont.stopReason === "max_tokens" || !cont.text.trim()) {
        throw new NonRetryableJobError(
          "anthropic section truncated after continue",
          `장 이어쓰기 실패: ${args.job.jobId}`,
          { usageCalls: calls, sectionOnly: true },
        );
      }
      markdown = `${markdown.trimEnd()}\n\n${cont.text.trim()}`;
      stopReason = cont.stopReason;
    }
  }

  // 대운 목록·개운 목록은 코드가 장 맨 앞에 붙인다(AI 출력과 분리, 후처리 전에 넣어 rawBody에 포함)
  markdown = ensureSectionHeadings(markdown, args.job.sectionIds, (id) => sectionTitle(id, args.chart.yearRoles.main, args.chart.maritalStatus, !args.chart.question?.trim()));
  // 첫마디 장의 앞부분(화면에 보인 글)은 후처리 전에 넣으면 문장이 지워질 수 있어 후처리 뒤에 넣는다
  if (args.job.jobId !== "intro_letter") markdown = injectFactBlocks(args.job.jobId, markdown, args.chart);
  const cautionYms = sanitizedCore.cautionYms;

  const styleOpts = {
    deferPastMonthFix: !isMockAi(), // 실제 생성은 Haiku 고쳐 쓰기가 먼저(jobs/handlers), 가짜 AI는 바로 코드 대체 문장
    jobId: args.job.jobId,
    name: args.chart.name,
    asOf: args.chart.asOf,
    ageYears: ageYearMapOf(args.chart),
    pastYms: pastOnlyYmsOf(args.chart),
    plainYms: plainYmsOf(args.chart),
    countFacts: { ...countFactsOf(args.chart), deadlineOkMonths: deadlineOkMonthsOf(args.chart, args.job.jobId) },
    mainYear: args.chart.yearRoles.main,
    daewoon: args.chart.daewoon,
    currentDaewoonIndex: args.chart.currentDaewoonIndex,
    gaewoon: args.chart.gaewoon,
    cautionYms,
    questionTiming: sanitizedCore.questionTiming,
    allowedSectionIds: args.job.sectionIds,
    weakness: getIljuProfile(args.chart.ilju).weakness,
    question: args.chart.question ?? undefined,
    married: args.chart.maritalStatus === "married",
    concern: args.chart.concern,
    yearClauses: yearClausesForJob(args.chart, args.job.jobId),
    hookLines: getIljuProfile(args.chart.ilju).hookLines,
    dayElementWord: dayElementWord(args.chart.dayMaster?.element),
  };
  const processed = postprocessSection(markdown, args.chart.age, styleOpts);
  if (args.job.jobId === "myeongsik") processed.markdown = replaceMyeongsikEvidence(mergeEvidenceLines(processed.markdown), args.chart);
  if (args.job.jobId === "answer_futureLetters") processed.markdown = replaceAnswerEvidence(processed.markdown, args.chart);
  if (args.job.jobId === "intro_letter") processed.markdown = injectFactBlocks(args.job.jobId, processed.markdown, args.chart);
  const rawBody = processed.markdown;
  let finalMarkdown = processed.markdown;
  let styleIssues = processed.styleIssues;
  let styleRewrites: StyleRewrite[] = [];

  // 후처리가 지운 문장(최대 3개)은 그냥 버리지 않고 Haiku가 그 문장 하나와 앞뒤 문장만 보고 고쳐 쓴다. 다시 걸리거나 실패하면 삭제 유지
  if (!isMockAi() && !args.skipRewrite && restoreCandidates(markdown, finalMarkdown).length > 0) {
    try {
      const restored = await restoreDeletedSentences({
        original: markdown,
        final: finalMarkdown,
        rewriter: async (prompt) => {
          const res = await anthropicMessages({
            model: HAIKU_MODEL,
            system: RESTORE_SYSTEM,
            messages: [{ role: "user", content: prompt }],
            maxTokens: 300,
            role: "core",
          });
          calls.push({
            phase: "rewrite",
            model: HAIKU_MODEL,
            inputTokens: res.usage.inputTokens,
            outputTokens: res.usage.outputTokens,
            cacheCreationInputTokens: res.usage.cacheCreationInputTokens,
            cacheReadInputTokens: res.usage.cacheReadInputTokens,
            stopReason: res.stopReason,
          });
          return res.text.trim();
        },
        reprocess: (md) => postprocessSection(md, args.chart.age, styleOpts).markdown,
      });
      finalMarkdown = restored.markdown;
      styleRewrites = restored.restored;
    } catch (err) {
      if (isDevLog()) console.warn("section restore failed", args.job.jobId, err instanceof Error ? err.message : String(err));
    }
  }

  if (!isMockAi() && !args.skipRewrite && hasCorrectableIssues(styleIssues)) {
    const sentences = collectCorrectableSentences(finalMarkdown, { cautionYms });
    if (sentences.length > 0) {
      try {
        const rewrite = await anthropicMessages({
          model: HAIKU_MODEL,
          system: STYLE_REWRITE_SYSTEM,
          messages: [{ role: "user", content: buildStyleRewriteUserPrompt(sentences, rewriteContext(args.chart)) }],
          maxTokens: STYLE_REWRITE_MAX_TOKENS,
          role: "core",
        });
        calls.push({
          phase: "rewrite",
          model: HAIKU_MODEL,
          inputTokens: rewrite.usage.inputTokens,
          outputTokens: rewrite.usage.outputTokens,
          cacheCreationInputTokens: rewrite.usage.cacheCreationInputTokens,
          cacheReadInputTokens: rewrite.usage.cacheReadInputTokens,
          stopReason: rewrite.stopReason,
        });
        const fixes = parseStyleRewriteResponse(
          rewrite.text,
          sentences.map((s) => s.id),
        );
        if (fixes.size > 0) {
          const applied = applySentenceRewrites(finalMarkdown, sentences, fixes);
          const deduped = deduplicateSentences(applied.markdown);
          const nearDeduped = deduplicateNearSentences(deduped.markdown);
          const reprocessed = postprocessSection(nearDeduped.markdown, args.chart.age, styleOpts);
          finalMarkdown = reprocessed.markdown;
          styleRewrites = applied.rewrites;
          styleIssues = [
            ...reprocessed.styleIssues,
            ...deduped.removed,
            ...nearDeduped.removed,
          ];
        }
      } catch (err) {
        if (isDevLog()) {
          console.warn(
            "section style rewrite failed",
            args.job.jobId,
            err instanceof Error ? err.message : String(err),
          );
        }
      }
    }
  }

  const totals = sumTokens(calls);
  return {
    markdown: finalMarkdown,
    rawBody,
    originalBody: markdown,
    styleIssues,
    styleRewrites,
    durationMs: Date.now() - started,
    inputTokens: totals.inputTokens,
    outputTokens: totals.outputTokens,
    stopReason,
    calls,
    continued,
    rawCharCount,
    contentBlockCounts,
  };
}

/**
 * dev 전용: 저장된 rawBody에 후처리만(runRewrite=false, AI 0원) 또는
 * 후처리+Haiku 교정(runRewrite=true, Haiku만)을 다시 적용한다.
 */
export async function reprocessStoredSection(args: {
  rawMarkdown: string;
  chart: ChartFacts;
  core: CoreInsight;
  job: SectionJob;
  runRewrite: boolean;
}): Promise<{
  markdown: string;
  styleIssues: { kind: string; match: string; line: number }[];
  styleRewrites: StyleRewrite[];
  calls: UsageCallMeta[];
}> {
  const sanitizedCore = sanitizeCoreMonthConflicts(args.chart, args.core);
  const cautionYms = sanitizedCore.cautionYms;
  const styleOpts = {
    jobId: args.job.jobId,
    name: args.chart.name,
    asOf: args.chart.asOf,
    ageYears: ageYearMapOf(args.chart),
    pastYms: pastOnlyYmsOf(args.chart),
    plainYms: plainYmsOf(args.chart),
    countFacts: { ...countFactsOf(args.chart), deadlineOkMonths: deadlineOkMonthsOf(args.chart, args.job.jobId) },
    mainYear: args.chart.yearRoles.main,
    daewoon: args.chart.daewoon,
    currentDaewoonIndex: args.chart.currentDaewoonIndex,
    gaewoon: args.chart.gaewoon,
    cautionYms,
    questionTiming: sanitizedCore.questionTiming,
    allowedSectionIds: args.job.sectionIds,
    weakness: getIljuProfile(args.chart.ilju).weakness,
    question: args.chart.question ?? undefined,
    married: args.chart.maritalStatus === "married",
    concern: args.chart.concern,
    yearClauses: yearClausesForJob(args.chart, args.job.jobId),
    hookLines: getIljuProfile(args.chart.ilju).hookLines,
    dayElementWord: dayElementWord(args.chart.dayMaster?.element),
  };

  const headed = ensureSectionHeadings(args.rawMarkdown, args.job.sectionIds, (id) => sectionTitle(id, args.chart.yearRoles.main, args.chart.maritalStatus, !args.chart.question?.trim()));
  const processed = postprocessSection(headed, args.chart.age, styleOpts);
  if (args.job.jobId === "myeongsik") processed.markdown = replaceMyeongsikEvidence(mergeEvidenceLines(processed.markdown), args.chart);
  if (args.job.jobId === "answer_futureLetters") processed.markdown = replaceAnswerEvidence(processed.markdown, args.chart);
  processed.markdown = finalizeSentenceFixes(args.chart, processed.markdown, args.job.jobId);
  let finalMarkdown = processed.markdown;
  let styleIssues = processed.styleIssues;
  let styleRewrites: StyleRewrite[] = [];
  const calls: UsageCallMeta[] = [];

  if (args.runRewrite && !isMockAi() && hasCorrectableIssues(styleIssues)) {
    const sentences = collectCorrectableSentences(finalMarkdown, { cautionYms });
    if (sentences.length > 0) {
      const rewrite = await anthropicMessages({
        model: HAIKU_MODEL,
        system: STYLE_REWRITE_SYSTEM,
        messages: [{ role: "user", content: buildStyleRewriteUserPrompt(sentences, rewriteContext(args.chart)) }],
        maxTokens: STYLE_REWRITE_MAX_TOKENS,
        role: "core",
      });
      calls.push({
        phase: "rewrite",
        model: HAIKU_MODEL,
        inputTokens: rewrite.usage.inputTokens,
        outputTokens: rewrite.usage.outputTokens,
        cacheCreationInputTokens: rewrite.usage.cacheCreationInputTokens,
        cacheReadInputTokens: rewrite.usage.cacheReadInputTokens,
        stopReason: rewrite.stopReason,
      });
      const fixes = parseStyleRewriteResponse(
        rewrite.text,
        sentences.map((s) => s.id),
      );
      if (fixes.size > 0) {
        const applied = applySentenceRewrites(finalMarkdown, sentences, fixes);
        const deduped = deduplicateSentences(applied.markdown);
        const nearDeduped = deduplicateNearSentences(deduped.markdown);
        const reprocessed = postprocessSection(nearDeduped.markdown, args.chart.age, styleOpts);
        finalMarkdown = reprocessed.markdown;
        styleRewrites = applied.rewrites;
        styleIssues = [
          ...reprocessed.styleIssues,
          ...deduped.removed,
          ...nearDeduped.removed,
        ];
      }
    }
  }

  return { markdown: finalMarkdown, styleIssues, styleRewrites, calls };
}

/** Haiku 교정에 같이 주는 기준: 결제일과 복기·신년 연도 */
function rewriteContext(chart: ChartFacts): RewriteContext {
  const [y, m, d] = chart.asOf.slice(0, 10).split("-").map(Number);
  return {
    payDateLabel: `${y}년 ${m}월 ${d}일`,
    reviewYear: chart.yearRoles.review,
    mainYear: chart.yearRoles.main,
  };
}
