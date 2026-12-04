/**
 * 3단계: 열두 달 풀이를 Haiku가 한 번에, 서로 겹치지 않게 쓴다.
 * 코드가 정하는 것: 달 이름·방향·일어나는 일과 할 일의 종류·표식이 뜻하는 일(말뿌리·순위)·결제월·지난 달 시제.
 * AI가 쓰는 것: 신호 한 문장 + 할 일 한 문장 + (표식 달만) 표식 한 문장. 표식 문장은 뜻(말뿌리·순위 말)만 지키면 표현을 바꿔도 된다.
 * - 대상: 아직 오지 않은(future) 달만. 지난 달·결제월 블록은 코드 문장 그대로.
 * - 통과 조건(달마다): 표식 뜻 보존, 길이, 열두 달 금지어, 다른 달·연도·점수 없음, 방향 반대 말 없음, 문장 시작·끝맺음이 다른 달과 겹치지 않음,
 *   그리고 장 감사(치명 수)가 늘지 않아야 한다. 통과하지 못한 달만 코드 문장으로 대신한다. 실패·시간 초과도 코드 문장 유지.
 */
import type { ChartFacts } from "../saju/compute";
import { fixMissingSentenceSpace } from "../ai/code-fixes";
import { sentenceSimilarity } from "../ai/postprocess";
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
  "너는 사주 리포트의 '열두 달' 문장 담당이다. 아래 달들의 열두 달 풀이를 한 번에, 서로 겹치지 않게 자연스럽게 쓴다. 달마다 코드가 정한 사실(달 이름·방향·일어나는 일의 종류·할 일의 종류·표식이 뜻하는 일)을 주고, 너는 그 사실을 문장으로 푼다.",
  "규칙: ① 달 이름·방향(좋음/조심/쉬어 감/다지기)과 일어나는 일·할 일의 종류는 뜻을 바꾸거나 반대로 쓰지 않는다. ② 표식이 있는 달은 마지막 문장에서 '표식이 뜻하는 일'의 말을 글자 그대로 포함해 말하되, 문장 틀은 달마다 다르게 쓴다(순위가 있으면 가장·두 번째·세 번째 같은 순위 말도 지킨다). 표식이 없으면 표식 말을 쓰지 않는다. ③ 반말(~야/~해/~어), 신호 한 문장 + 할 일 한 문장 + (표식 달만) 표식 한 문장. ④ 열두 달 전체에서 문장 시작 어절과 끝맺음을 겹치지 않게 하고, '이 달은 ~알맞은 달이야'·'하루 묵힌 뒤에'·'생활 전반' 같은 같은 틀과 뭉뚱그린 말을 되풀이하지 않는다. 일어나는 일의 종류를 구체적인 생활 장면으로 쓴다. ⑤ 다른 달·연도·숫자·점수·'재료·코드·태그' 같은 말은 쓰지 않는다. ⑥ 새 사실·새 일정을 지어내지 않는다. ⑦ 길이는 코드 문장의 1.5배 안쪽으로, 군더더기 없이 쓴다.",
  '입력의 ym마다 하나씩 JSON {"months":[{"ym":"2027-07","text":"..."}]}로만 답한다.',
].join("\n");

const POS = /좋은\s*흐름|기회가|잘\s*풀|순조|술술|열려|트여|트인|반가운|좋은\s*소식/;
const NEG = /조심|부딪|엇갈|흔들|피로가\s*쌓|무리|다투|갈등|어긋/;
const compact = (t: string): string => t.replace(/[\s.,!?·'"]/g, "");
const RANK_CUE: Record<number, RegExp> = { 1: /가장|제일|첫손|만한\s*때가\s*없/, 2: /두\s*번째|한\s*번\s*더|놓쳤다면/, 3: /세\s*번째|앞선\s*두\s*달/ };

/** 코드 문장에서 표식 문장을 뺀 앞부분(신호·할 일) */
function bodyOf(m: MonthLife): string {
  return m.marker && m.text.endsWith(m.marker) ? m.text.slice(0, m.text.length - m.marker.length).trim() : m.text;
}

export function buildPolishUser(rows: MonthLife[]): string {
  const rankWord = (r: 1 | 2 | 3 | null | undefined): string => (r === 1 ? "가장 알맞은 달(1순위)" : r === 2 ? "두 번째로 알맞은 달(2순위)" : r === 3 ? "세 번째로 알맞은 달(3순위)" : "알맞은 달");
  return [
    "[달별 코드 사실]",
    ...rows.map(
      (m) =>
        `- ym ${m.ym} · ${m.label} · 방향 ${m.dir}\n  코드 문장(참고, 뜻만 지키고 표현은 바꾼다): ${bodyOf(m)}\n  표식이 뜻하는 일: ${m.markerP ? `"${m.markerP}" — ${rankWord(m.markerRank)}` : "없음(표식 말을 쓰지 않는다)"}`,
    ),
    "",
    '위 달들의 풀이를 JSON {"months":[{"ym","text"}]}로만 답해라.',
  ].join("\n");
}

/** 다듬은 문장이 받아들일 만한가: 표식 뜻 보존(말·순위), 길이, 금지어, 다른 달·연도 없음, 방향 반대 말 없음 */
export function polishLooksSafe(m: MonthLife, text: string): { ok: boolean; why?: string } {
  const t = text.trim();
  if (!t || /\n/.test(t)) return { ok: false, why: "빈 문장·줄바꿈" };
  if (m.markerP) {
    // 표식이 뜻하는 일(예: "원하는 생활 기준을 정리하기")의 말뿌리는 글자 그대로 있어야 한다
    const stem = compact(m.markerP.replace(/기$/, ""));
    if (!compact(t).includes(stem)) return { ok: false, why: "표식이 뜻하는 일이 빠짐" };
    if (m.markerRank && !RANK_CUE[m.markerRank].test(t)) return { ok: false, why: "표식 순위 말이 빠짐" };
  } else if (/알맞은\s*달|눈여겨|제격|가장\s*좋/.test(t) && !/알맞은\s*달|눈여겨|제격|가장\s*좋/.test(m.text)) {
    return { ok: false, why: "표식이 없는 달에 표식 말" };
  }
  // 정보량 보존: 두 문장을 한 문장으로 합쳐 줄이지 않는다(코드 문장의 문장 수, 최대 3, 최소 2 이상이어야 한다)
  const count = (x: string): number => x.split(/(?<=[.!?])\s+/).filter(Boolean).length;
  if (count(t) < Math.max(2, Math.min(count(m.text), 3))) return { ok: false, why: "문장 수가 코드 문장보다 줄어듦" };
  const ratio = t.length / Math.max(1, m.text.length);
  if (ratio < 0.6 || ratio > 2.4) return { ok: false, why: `길이 ${ratio.toFixed(2)}배` };
  if (/\d{4}\s*년|\d{1,2}\s*월|\d\s*점|★/.test(t)) return { ok: false, why: "다른 달·연도·점수 언급" };
  for (const ban of MONTH_BLOCK_BAN) {
    ban.re.lastIndex = 0;
    if (ban.re.test(t)) return { ok: false, why: "열두 달 금지어" };
  }
  if (/(?:재료|코드|태그|사실표|검수)/.test(t)) return { ok: false, why: "작성 과정 말" };
  // 상대 시간 말은 감사 치명이다("YYYY년 M월"로만 시기를 말한다). 지난·결제월과 달리 미래 달에 "지금"도 쓰지 않는다
  if (/이번\s*달|지금|올해|내년|작년|다음\s*달|이\s*시기|요즘/.test(t)) return { ok: false, why: "상대 시간 말" };
  const bad = m.label === "조심할 달" || m.label === "쉬어 가는 달";
  if (bad && POS.test(t) && !POS.test(m.text)) return { ok: false, why: "조심·쉬어 가는 달에 좋은 방향 말" };
  if (m.label === "좋은 달" && NEG.test(t) && !NEG.test(m.text)) return { ok: false, why: "좋은 달에 부담 방향 말" };
  if (!/[.!]$/.test(t)) return { ok: false, why: "끝맺음 없음" };
  return { ok: true };
}

/** 표식 문장(마지막 문장)의 앞 세 어절 */
function markerKeyOf(text: string): string {
  const last = text.split(/(?<=[.!?])\s+/).filter(Boolean).pop() ?? "";
  return last.replace(/[.,!?]/g, "").split(/\s+/).slice(0, 3).join(" ");
}

export type PolishOutcome = { updated?: string; rewritten: string[]; rejected: { ym: string; why: string }[]; calls: Awaited<ReturnType<ReviewCall>>[]; status: "ok" | "none" | "failed"; error?: string };

/** threeYears 본문의 미래 달 블록을 한 번에 다시 쓴다. 바뀐 본문이 있으면 updated로 돌려준다 */
export async function polishMonthBlocks(args: { chart: ChartFacts; core?: { questionTiming?: string }; threeYears: string; call: ReviewCall }): Promise<PolishOutcome> {
  const out: PolishOutcome = { rewritten: [], rejected: [], calls: [], status: "none" };
  try {
    const rows = monthLifeList(args.chart).filter((m) => !m.past && !m.current && m.text && args.threeYears.includes(m.text));
    if (!rows.length) return out;
    const r = await args.call({ system: POLISH_SYSTEM, user: buildPolishUser(rows), maxTokens: 3000, jsonSchema: POLISH_SCHEMA });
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
    const acceptedSentences: string[] = [];
    const markerKeys = new Set<string>();
    const startsUsed = new Map<string, number>();
    const tailsUsed = new Map<string, number>();
    const startOf = (t: string): string => compact(t).slice(0, 5);
    const tailOf = (t: string): string => compact(t).slice(-6);
    for (const item of parsed.months ?? []) {
      const m = rows.find((x) => x.ym === item.ym);
      if (!m || !item.text) continue;
      const polished = fixMissingSentenceSpace(item.text.trim());
      const safe = polishLooksSafe(m, polished);
      if (!safe.ok) {
        out.rejected.push({ ym: m.ym, why: safe.why ?? "" });
        continue;
      }
      // 표식 문장은 앞 세 어절이 달마다 달라야 한다(분야 표식 틀 중복 감사)
      if (m.markerP) {
        const key3 = markerKeyOf(polished);
        if (markerKeys.has(key3)) {
          out.rejected.push({ ym: m.ym, why: "표식 문장 앞 세 어절이 다른 달과 같음" });
          continue;
        }
      }
      // 열두 달 전체에서 문장 시작(앞 5자)·끝맺음(뒤 6자)이 같은 달은 2번까지만
      if ((startsUsed.get(startOf(polished)) ?? 0) >= 2 || (tailsUsed.get(tailOf(polished)) ?? 0) >= 2) {
        out.rejected.push({ ym: m.ym, why: "문장 시작·끝맺음이 다른 달과 겹침" });
        continue;
      }
      // 다른 달에 이미 쓴 문장과 거의 같은 문장(유사도 0.8 이상)이 있으면 근접 중복이라 이 달은 코드 문장으로 둔다
      const sents = polished.split(/(?<=[.!?])\s+/).filter(Boolean);
      if (sents.some((x) => acceptedSentences.some((y) => sentenceSimilarity(x, y) >= 0.8))) {
        out.rejected.push({ ym: m.ym, why: "다른 달 문장과 거의 같음" });
        continue;
      }
      const next = md.replace(m.text, polished);
      const after = auditSectionJob(args.chart, "threeYears", next, args.core).triggers.length;
      if (after > before) {
        out.rejected.push({ ym: m.ym, why: `감사 치명 ${before}→${after}` });
        continue;
      }
      md = next;
      startsUsed.set(startOf(polished), (startsUsed.get(startOf(polished)) ?? 0) + 1);
      tailsUsed.set(tailOf(polished), (tailsUsed.get(tailOf(polished)) ?? 0) + 1);
      acceptedSentences.push(...sents);
      if (m.markerP) markerKeys.add(markerKeyOf(polished));
      out.rewritten.push(m.ym);
    }
    if (md !== args.threeYears) out.updated = md;
    out.status = "ok";
    return out;
  } catch (e) {
    return { ...out, status: "failed", error: e instanceof Error ? e.message.slice(0, 120) : "unknown" };
  }
}
