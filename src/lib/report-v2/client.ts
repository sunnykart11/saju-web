/**
 * Anthropic Messages API 스트리밍 호출(fetch, 새 라이브러리 없음). 구조화 출력(output_config.format = json_schema)으로 JSON을 강제한다.
 * 스트리밍이라 긴 출력도 HTTP 연결이 끊기지 않는다(서버 함수 시간 제한은 별도: maxDuration).
 * 키는 환경변수(ANTHROPIC_API_KEY)에서만 읽고 로그에 남기지 않는다.
 */
import { NonRetryableJobError, RetryableJobError } from "./errors";

const DEFAULT_REPORT_MODEL = "claude-sonnet-5-5";

export function reportModel(): string {
  return (process.env.REPORT_MODEL ?? "").trim() || DEFAULT_REPORT_MODEL;
}

type StreamUsage = { inputTokens: number; outputTokens: number; cacheCreationInputTokens: number; cacheReadInputTokens: number };

export type StreamResult = {
  text: string;
  model: string;
  stopReason: string | null;
  usage: StreamUsage;
  durationMs: number;
};

type StreamArgs = {
  system: string;
  /** 모든 호출이 같은 공통 앞부분(명식표 등). 있으면 캐시 지점(cache_control)을 건다 */
  cachedPrefix?: string;
  user: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  /** 받는 중인 글(누적)을 가끔 넘긴다(진행률 표시용) */
  onProgress?: (textSoFar: string) => void | Promise<void>;
  progressEveryMs?: number;
  fetchImpl?: typeof fetch;
};

export async function streamReport(args: StreamArgs): Promise<StreamResult> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new NonRetryableJobError("ANTHROPIC_API_KEY missing", "AI 키가 설정되지 않았어");
  const model = reportModel();
  const started = Date.now();
  const body = {
    model,
    max_tokens: args.maxTokens ?? 64000,
    stream: true,
    // 생각은 끈다(표가 사실을 다 주므로 글쓰기에 시간을 쓴다). REPORT_THINKING=adaptive면 켠다
    thinking: process.env.REPORT_THINKING === "adaptive" ? { type: "adaptive" } : { type: "between_tools" },
    output_config: { effort: "high", format: { type: "json_schema", schema: args.schema } },
    fallbacks: "default",
    system: args.system,
    messages: [
      {
        role: "user",
        content: [
          ...(args.cachedPrefix ? [{ type: "text", text: args.cachedPrefix, cache_control: { type: "ephemeral" } }] : []),
          { type: "text", text: args.user },
        ],
      },
    ],
  };
  const res = await (args.fetchImpl ?? fetch)("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "server-side-fallback-2026-07-01",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok || !res.body) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    if (res.status === 429 || res.status >= 500) throw new RetryableJobError(`anthropic ${res.status}: ${detail}`, res.status);
    throw new NonRetryableJobError(`anthropic ${res.status}: ${detail}`, "리포트를 만들지 못했어");
  }

  const usage: StreamUsage = { inputTokens: 0, outputTokens: 0, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 };
  let servedModel = model;
  let stopReason: string | null = null;
  let text = "";
  let lastProgress = Date.now();
  const every = args.progressEveryMs ?? 10_000;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const handle = async (data: string) => {
    if (!data || data === "[DONE]") return;
    const ev = JSON.parse(data) as Record<string, unknown> & { type: string };
    if (ev.type === "message_start") {
      const msg = ev.message as { model?: string; usage?: Record<string, number> };
      if (msg.model) servedModel = msg.model;
      usage.inputTokens = msg.usage?.input_tokens ?? 0;
      usage.cacheCreationInputTokens = msg.usage?.cache_creation_input_tokens ?? 0;
      usage.cacheReadInputTokens = msg.usage?.cache_read_input_tokens ?? 0;
      usage.outputTokens = msg.usage?.output_tokens ?? 0;
    } else if (ev.type === "content_block_delta") {
      const d = ev.delta as { type: string; text?: string };
      if (d.type === "text_delta" && d.text) text += d.text;
      if (args.onProgress && Date.now() - lastProgress >= every) {
        lastProgress = Date.now();
        await args.onProgress(text);
      }
    } else if (ev.type === "message_delta") {
      const d = ev.delta as { stop_reason?: string };
      if (d.stop_reason) stopReason = d.stop_reason;
      const u = ev.usage as Record<string, number> | undefined;
      if (u?.output_tokens != null) usage.outputTokens = u.output_tokens;
      if (u?.input_tokens != null) usage.inputTokens = u.input_tokens;
    } else if (ev.type === "error") {
      const e = ev.error as { type?: string; message?: string };
      throw new RetryableJobError(`anthropic stream error: ${e?.type ?? ""} ${e?.message ?? ""}`.slice(0, 300), 529);
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const data = chunk
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("");
      await handle(data);
    }
  }
  return { text, model: servedModel, stopReason, usage, durationMs: Date.now() - started };
}
