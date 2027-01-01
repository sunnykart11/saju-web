/**
 * 대화 AI 호출(무료 대화·제자 상담 공용, fetch 스트리밍, 새 라이브러리 없음). 받는 글을 조각마다 onText로 넘겨 화면으로 바로 흘린다.
 * 키는 환경변수에서만 읽고 로그에 남기지 않는다.
 * 둘 다 답하기 전에 생각하지 않고 바로 쓰게 한다. 제자 상담은 Sonnet 5.5로 생각을 켜 두었더니 첫 글자까지 20초 넘게 걸렸다(2026-12-31 실측 23.6초).
 *  - 무료 대화: Sonnet 5.5, effort medium, 캐시 지점은 명식 데이터 표(context) 뒤
 *  - 제자 상담: Opus 5.6(2027-01-01부터, disciple/ask.ts가 모델을 정한다), effort low, 캐시 지점은 모든 손님에게 같은 공통 지시문(system) 뒤 — 손님마다 다른 재료는 캐시에 쓰지 않는다
 */
import { estimateUsd } from "../report-v2/pricing";

const DEFAULT_CHAT_MODEL = "claude-sonnet-5-5";
/**
 * 모델마다 다른 요청 모양. 표에 없는 모델에는 아무것도 붙이지 않는다(그 모델의 기본값으로 돈다).
 *  - Sonnet 5.5: thinking을 빼면 생각을 켠 채(adaptive)로 돌아 짧은 max_tokens를 생각에 다 쓴다(2026-12-21 실측: 답 0자, max_tokens).
 *    생각 끄기 = between_tools(effort high 이하에서, 이 모델만 받는다)
 *  - Opus 5.6: 생각을 끌 수 없다(between_tools·disabled 모두 400). thinking을 보내지 않고 effort low로 두면 대개 생각 없이 바로 쓴다
 *    (2027-01-01 실측: 답 10개 모두 첫 글자 1.4초 안). 안전 분류기가 답을 거절하면 서버가 다른 모델로 이어서 답하게 한다(fallbacks, 베타 헤더가 있어야 한다)
 */
const MODEL_SHAPE: Record<string, { thinking?: { type: string }; beta?: string; fallbacks?: string }> = {
  "claude-sonnet-5-5": { thinking: { type: "between_tools" } },
  "claude-opus-5-6": { beta: "server-side-fallback-2026-07-01", fallbacks: "default" },
};
export const chatModel = (): string => (process.env.CHAT_MODEL ?? "").trim() || DEFAULT_CHAT_MODEL;

export type ChatStreamResult = { text: string; usd: number; ms: number; stopReason: string | null };

export type ChatStreamArgs = {
  system: string;
  context: string;
  user: string;
  /** 비우면 CHAT_MODEL(없으면 기본 모델) */
  model?: string;
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
  /** 5분 캐시 지점을 어디 뒤에 두는가 */
  cache?: "system" | "context";
  signal?: AbortSignal;
  onText: (chunk: string) => void;
  fetchImpl?: typeof fetch;
};

export async function streamChat(args: ChatStreamArgs): Promise<ChatStreamResult> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY missing");
  const model = args.model ?? chatModel();
  const mark = { cache_control: { type: "ephemeral" } };
  const shared = args.cache === "system";
  const shape = MODEL_SHAPE[model] ?? {};
  const started = Date.now();
  const res = await (args.fetchImpl ?? fetch)("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", ...(shape.beta ? { "anthropic-beta": shape.beta } : {}) },
    signal: args.signal,
    body: JSON.stringify({
      model,
      max_tokens: args.maxTokens ?? 900,
      stream: true,
      ...(shape.thinking ? { thinking: shape.thinking } : {}),
      ...(shape.fallbacks ? { fallbacks: shape.fallbacks } : {}),
      // 짧은 답이라 effort는 medium(제자 상담은 low를 준다)
      output_config: { effort: args.effort ?? "medium" },
      system: shared ? [{ type: "text", text: args.system, ...mark }] : args.system,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: args.context, ...(shared ? {} : mark) },
            { type: "text", text: args.user },
          ],
        },
      ],
    }),
  });
  if (!res.ok || !res.body) throw new Error(`anthropic ${res.status}`);

  let text = "";
  let stopReason: string | null = null;
  const u = { input: 0, output: 0, cacheW: 0, cacheR: 0 };
  let servedModel = model;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n\n")) >= 0) {
      const data = buf
        .slice(0, idx)
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("");
      buf = buf.slice(idx + 2);
      if (!data || data === "[DONE]") continue;
      const ev = JSON.parse(data) as { type: string; [k: string]: unknown };
      if (ev.type === "message_start") {
        const m = ev.message as { model?: string; usage?: Record<string, number> };
        if (m.model) servedModel = m.model;
        u.input = m.usage?.input_tokens ?? 0;
        u.cacheW = m.usage?.cache_creation_input_tokens ?? 0;
        u.cacheR = m.usage?.cache_read_input_tokens ?? 0;
      } else if (ev.type === "content_block_delta") {
        const d = ev.delta as { type: string; text?: string };
        if (d.type === "text_delta" && d.text) {
          text += d.text;
          args.onText(d.text);
        }
      } else if (ev.type === "message_delta") {
        const d = ev.delta as { stop_reason?: string };
        if (d.stop_reason) stopReason = d.stop_reason;
        const usage = ev.usage as Record<string, number> | undefined;
        if (usage?.output_tokens != null) u.output = usage.output_tokens;
      } else if (ev.type === "error") {
        throw new Error("anthropic stream error");
      }
    }
  }
  const usd = estimateUsd({ model: servedModel, inputTokens: u.input, outputTokens: u.output, cacheCreationInputTokens: u.cacheW, cacheReadInputTokens: u.cacheR });
  return { text, usd, ms: Date.now() - started, stopReason };
}
