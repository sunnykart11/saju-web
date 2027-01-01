/**
 * 전환 측정(우리 서버 Redis 카운터만). 이름·생일·질문·이메일은 이벤트에 넣지 않고, 외부 분석·광고 도구로도 보내지 않는다.
 * 키: `metric:{YYYY-MM-DD}`(해시, 필드 `{이벤트}:{mode}`, HINCRBY). mode는 첫마디 생성 방식(code/ai)이고, home_click은 첫 화면에서 누른 제자다('인기' 딱지, online.ts).
 */
import { DISCIPLE_IDS } from "@/config/disciples";
import { getRedis } from "./store";

const METRIC_EVENTS = ["preview_view", "chapters_scroll", "pay_click", "pay_complete", "invite_start", "home_click"] as const;
type MetricEvent = (typeof METRIC_EVENTS)[number];
const METRIC_MODES = ["bank", "code", "ai", ...DISCIPLE_IDS] as const;
type MetricMode = (typeof METRIC_MODES)[number];

/** 보존: 400일 */
const METRIC_TTL_SECONDS = 400 * 24 * 60 * 60;

export function isMetricEvent(v: unknown): v is MetricEvent {
  return typeof v === "string" && (METRIC_EVENTS as readonly string[]).includes(v);
}
export function isMetricMode(v: unknown): v is MetricMode {
  return typeof v === "string" && (METRIC_MODES as readonly string[]).includes(v);
}

export function metricKey(at: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  return `metric:${p}`;
}

/** 실패해도 화면·결제 흐름을 막지 않는다 */
export async function recordMetric(event: MetricEvent, mode: MetricMode, at = new Date()): Promise<boolean> {
  try {
    const r = getRedis();
    const key = metricKey(at);
    await r.hincrby(key, `${event}:${mode}`, 1);
    await r.expire(key, METRIC_TTL_SECONDS);
    return true;
  } catch {
    return false;
  }
}
