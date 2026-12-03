/**
 * 3단계: 열두 달 블록의 신호·할 일 두 문장을 Haiku가 자연스럽게 다듬는다.
 * 코드가 정한 사실(달 이름·방향·할 일 종류·표식 문장)은 그대로 두는 조건이다.
 * - 대상: 아직 오지 않은(future) 달만. 지난 달·결제월 블록은 코드 문장 그대로.
 * - 표식 문장(질문·연애·결혼 달)은 글자 그대로 끝에 붙어 있어야 한다.
 * - 통과 조건: 표식 보존·길이·금지어·다른 달/연도 언급 없음·방향 반대 말 없음, 그리고 장 감사(치명 수)가 늘지 않아야 한다.
 *   하나라도 못 지키면 그 달은 코드 문장을 그대로 쓴다. 실패·시간 초과도 코드 문장 유지.
 */
import type { ChartFacts } from "../saju/compute";
import { fixMissingSentenceSpace } from "../ai/code-fixes";
import { MONTH_BLOCK_BAN } from "../ai/forbidden-phrases";
import { monthLifeList, type MonthLife } from "./life-language";
import { auditSectionJob } from "./section-audit";
import type { ReviewCall } from "./consistency-review";

export const POLISH_SCHEMA = {
  type: "object",
  properties: {
    months: {
      type: "array",
      items: {
        type: "object",
        properties: { ym: { type: "string" }, text: { type: "string" } },
        required: ["ym", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["months"],
  additionalProperties: false,
} as const;

export const POLISH_SYSTEM = [
  "너는 사주 리포트의 '열두 달' 문장 다듬기 담당이다. 달마다 코드가 정한 문장(신호 한 문장 + 할 일 한 문장 + 끝의 표식 문장)을 받아, 신호·할 일 두 문장만 더 자연스럽게 다시 쓴다.",
  "규칙: ① 달 이름·방향(좋음/조심/쉬어 감/다지기)과 일어나는 일의 종류·할 일의 종류는 그대로 둔다(뜻을 바꾸거나 반대로 쓰지 않는다). ② 끝의 표식 문장이 있으면 글자 하나 바꾸지 말고 맨 끝에 그대로 붙인다. 표식이 없으면 붙이지 않는다. ③ 반말(~야/~해/~어), 신호 한 문장 + 할 일 한 문장(총 두 문장, 표식 포함 시 세 문장). ④ 달마다 문장 시작과 끝맺음을 서로 다르게 쓰고 같은 꼬리말('~하기 알맞은 달이야'·'하루 묵힌 뒤에')을 되풀이하지 않는다. '생활 전반' 같은 뭉뚱그린 말 대신 주어진 일의 종류를 구체적인 생활 장면으로 쓴다. ⑤ 다른 달·연도·숫자·점수·'재료·코드·태그' 같은 말은 쓰지 않는다. ⑥ 새 사실·새 일정을 지어내지 않는다.",
  "입력의 ym마다 하나씩 JSON {\"months\":[{\"ym\":\"2027-07\",\"text\":\"...\"}]}로만 답한다.",
].join("\n");

const POS = /좋은\s*흐름|기회가|잘\s*풀|순조|술술|열려|트여|트인|반가운|좋은\s*소식/;
const NEG = /조심|부딪|엇갈|흔들|피로가\s*쌓|무리|다투|갈등|어긋/;

function bodyOf(m: MonthLife): string {
  return m.marker && m.text.endsWith(m.marker) ? m.text.slice(0, m.text.length - m.marker.length).trim() : m.text;
}

export function buildPolishUser(rows: MonthLife[]): string {
  return [
    "[달별 코드 문장]",
    ...rows.map((m) => `- ym ${m.ym} · ${m.label} · 방향 ${m.dir}\n  신호·할 일: ${bodyOf(m)}\n  표식 문장(글자 그대로 끝에 붙임): ${m.marker ?? "없음"}`),
    "",
    '위 달들을 다듬어 JSON {"months":[{"ym","text"}]}로만 답해라.',
  ].join("\n");
}

/** 다듬은 문장이 받아들일 만한가 */
export function polishLooksSafe(m: MonthLife, text: string): { ok: boolean; why?: string } {
  const t = text.trim();
  if (!t || /\n/.test(t)) return { ok: false, why: "빈 문장·줄바꿈" };
  if (m.marker) {
    if (!t.endsWith(m.marker)) return { ok: false, why: "표식 문장이 글자 그대로 끝에 없음" };
  }
  const body = m.marker && t.endsWith(m.marker) ? t.slice(0, t.length - m.marker.length).trim() : t;
  const ratio = body.length / Math.max(1, bodyOf(m).length);
  if (ratio < 0.6 || ratio > 1.7) return { ok: false, why: `길이 ${ratio.toFixed(2)}배` };
  if (/\d{4}\s*년|\d{1,2}\s*월|\d\s*점|★/.test(body)) return { ok: false, why: "다른 달·연도·점수 언급" };
  for (const ban of MONTH_BLOCK_BAN) {
    ban.re.lastIndex = 0;
    if (ban.re.test(body)) return { ok: false, why: "열두 달 금지어" };
  }
  if (/(?:재료|코드|태그|사실표|검수)/.test(body)) return { ok: false, why: "작성 과정 말" };
  const bad = m.label === "조심할 달" || m.label === "쉬어 가는 달";
  if (bad && POS.test(body) && !POS.test(bodyOf(m))) return { ok: false, why: "조심·쉬어 가는 달에 좋은 방향 말" };
  if (m.label === "좋은 달" && NEG.test(body) && !NEG.test(bodyOf(m))) return { ok: false, why: "좋은 달에 부담 방향 말" };
  if (!/[.!]$/.test(t)) return { ok: false, why: "끝맺음 없음" };
  return { ok: true };
}

export type PolishOutcome = { updated?: string; rewritten: string[]; rejected: { ym: string; why: string }[]; calls: Awaited<ReturnType<ReviewCall>>[]; status: "ok" | "none" | "failed"; error?: string };

/** threeYears 본문의 미래 달 블록을 다듬는다. 바뀐 본문이 있으면 updated로 돌려준다 */
export async function polishMonthBlocks(args: { chart: ChartFacts; core?: { questionTiming?: string }; threeYears: string; call: ReviewCall }): Promise<PolishOutcome> {
  const out: PolishOutcome = { rewritten: [], rejected: [], calls: [], status: "none" };
  try {
    const rows = monthLifeList(args.chart).filter((m) => !m.past && !m.current && m.text && args.threeYears.includes(m.text));
    if (!rows.length) return out;
    const r = await args.call({ system: POLISH_SYSTEM, user: buildPolishUser(rows), maxTokens: 2500, jsonSchema: POLISH_SCHEMA });
    out.calls.push(r);
    let parsed: { months?: { ym?: string; text?: string }[] } = {};
    try {
      parsed = JSON.parse(/\{[\s\S]*\}/.exec(r.text)?.[0] ?? "{}") as typeof parsed;
    } catch {
      out.status = "failed";
      out.error = "json";
      return out;
    }
    let md = args.threeYears;
    const before = auditSectionJob(args.chart, "threeYears", md, args.core).triggers.length;
    for (const item of parsed.months ?? []) {
      const m = rows.find((x) => x.ym === item.ym);
      if (!m || !item.text) continue;
      const polished = fixMissingSentenceSpace(item.text.trim());
      const safe = polishLooksSafe(m, polished);
      if (!safe.ok) {
        out.rejected.push({ ym: m.ym, why: safe.why ?? "" });
        continue;
      }
      const next = md.replace(m.text, polished);
      const after = auditSectionJob(args.chart, "threeYears", next, args.core).triggers.length;
      if (after > before) {
        out.rejected.push({ ym: m.ym, why: `감사 치명 ${before}→${after}` });
        continue;
      }
      md = next;
      out.rewritten.push(m.ym);
    }
    if (md !== args.threeYears) out.updated = md;
    out.status = "ok";
    return out;
  } catch (e) {
    return { ...out, status: "failed", error: e instanceof Error ? e.message.slice(0, 120) : "unknown" };
  }
}
