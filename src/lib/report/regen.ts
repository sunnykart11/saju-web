/**
 * 감사 치명 → 그 장만 1회 재생성하는 구조의 순수 함수들. AI 호출 없음.
 *
 * 흐름: 장 생성 → 장 단위 감사(section-audit) → 트리거가 있으면 재생성 작업(QStash `regen`) → 재감사 →
 *       더 나은 쪽 채택 → 그래도 남으면 삭제형 안전망(applySafetyNet)과 운영자 알림.
 */
import { applyLegacyDeletions } from "../ai/postprocess";
import type { ChartFacts } from "../saju/compute";
import type { RegenTrigger } from "../store";
import { stripDisallowedMonths } from "./month-policy";

/** 장당 재생성 횟수 */
export const REGEN_PER_SECTION = 1;

/** 같은 코드·같은 문장은 한 번만 */
export function dedupeTriggers(triggers: RegenTrigger[]): RegenTrigger[] {
  const seen = new Set<string>();
  const out: RegenTrigger[] = [];
  for (const t of triggers) {
    const key = `${t.code}|${t.snippet.slice(0, 80)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

/** 직전 본문의 치명 목록을 프롬프트에 붙일 수정 지시 줄로 만든다(최대 8줄) */
export function buildRegenNotes(triggers: RegenTrigger[]): string[] {
  return dedupeTriggers(triggers)
    .slice(0, 8)
    .map((t) => `- [${t.code}] "${t.snippet.replace(/\s+/g, " ").slice(0, 110)}"${t.note ? ` — ${t.note.slice(0, 120)}` : ""}`);
}

/** 재생성 결과 채택: 트리거가 더 적은 쪽, 같으면 새로 쓴 쪽 */
export function pickBetter(firstCount: number, secondCount: number): "first" | "second" {
  return secondCount <= firstCount ? "second" : "first";
}

/** 마지막 안전망: 재생성 뒤에도 남은 경우에만 쓰는 삭제형 후처리 */
export function applySafetyNet(markdown: string, chart: ChartFacts, jobId: string, questionTiming?: string): string {
  const months = stripDisallowedMonths(markdown, chart, jobId);
  return applyLegacyDeletions(months, { jobId, questionTiming });
}

/** 운영자 알림(지금은 구조화 로그. 발송 메일이 실제로 붙으면 이 함수에서 보낸다). 이름·생년월일·질문은 싣지 않는다 */
export function opsAlertLine(orderId: string, jobId: string, remaining: RegenTrigger[], reason: string): string {
  return `OPS_ALERT ${JSON.stringify({ orderId, jobId, reason, remaining: remaining.map((t) => ({ code: t.code, section: t.section, line: t.line })) })}`;
}
