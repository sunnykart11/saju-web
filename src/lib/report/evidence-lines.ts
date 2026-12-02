/**
 * 사주명식풀이의 📜 근거 줄은 장 끝에 1번만 둔다. 소제목마다 달린 근거 줄은 모아서 장 끝(✅ 한마디 앞) 한 줄로 합친다.
 * 순수 함수(AI 호출 없음).
 */

import type { ChartFacts } from "../saju/compute";
import { questionPhraseOf } from "./question-intent";
import { buildTimingPlan } from "./timing-plan";


/** 질문 장의 📜 근거 줄(연·월 간지는 코드 값). 질문 달이 있으면 그 달들, 없으면 두 해의 흐름 */
export function answerEvidenceLine(chart: ChartFacts): string {
  const plan = buildTimingPlan(chart);
  const yearGz = (y: number) => {
    const r = chart.yearly.find((x) => x.year === y);
    return r ? `${r.stem}${r.branch}년` : "";
  };
  if (chart.question?.trim() && plan.questionMonths.length) {
    const focus = questionPhraseOf(chart.question, chart.concern, chart.maritalStatus);
    const rank = ["가장 알맞은", "두 번째로 알맞은", "세 번째로 알맞은"];
    const parts = plan.questionMonths.map((ym, i) => {
      const m = chart.monthly.find((x) => x.ym === ym);
      return `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월${m ? ` ${m.stem}${m.branch}월` : ""}(${focus}에 ${rank[i] ?? "알맞은"} 달)`;
    });
    return `📜 근거: ${parts.join(" · ")}`;
  }
  const r = chart.yearRoles;
  return `📜 근거: ${r.review}년 ${yearGz(r.review)} · ${r.main}년 ${yearGz(r.main)}의 흐름과 타고난 구조`;
}

/** 질문 장(<<<SAJU:answer>>> ~ 다음 표식)의 📜 근거 줄을 코드가 만든 줄로 바꾼다(여러 줄이면 첫 줄만 남기고 지운다). 없으면 ✅ 앞에 넣는다 */
export function replaceAnswerEvidence(markdown: string, chart: ChartFacts): string {
  const start = markdown.indexOf("<<<SAJU:answer>>>");
  const startAt = start >= 0 ? start : markdown.search(/^##\s*(?:아씨에게 물은 한 가지|(?:\d{4}년 )?아씨가 짚어 주는 한 가지)/m);
  if (startAt < 0) return markdown;
  const nextMark = markdown.indexOf("<<<SAJU:", startAt + 5);
  const end = nextMark >= 0 ? nextMark : markdown.length;
  const body = markdown.slice(startAt, end);
  const lines = body.split("\n");
  const line = answerEvidenceLine(chart);
  const idxs = lines.map((l, i) => (/^\s*📜/.test(l) ? i : -1)).filter((i) => i >= 0);
  let out: string[];
  if (idxs.length) {
    out = lines.map((l, i) => (i === idxs[0] ? line : idxs.includes(i) ? "\u0000" : l)).filter((l) => l !== "\u0000");
  } else {
    const adv = lines.findIndex((l) => /^\s*✅/.test(l));
    const at = adv >= 0 ? adv : lines.length;
    out = [...lines.slice(0, at), line, "", ...lines.slice(at)];
  }
  return markdown.slice(0, startAt) + out.join("\n") + markdown.slice(end);
}

/**
 * 사주명식풀이의 📜 근거 줄은 코드가 만든다(AI가 쓰면 순서가 뒤바뀌거나 문장이 깨진다).
 * 여덟 글자를 해·달·날·시 순서로 그대로 적는다(시간을 모르면 세 기둥만).
 */
export function myeongsikEvidenceLine(chart: ChartFacts): string {
  const p = chart.pillars;
  const g = (x: { stem: string; branch: string }) => `${x.stem}${x.branch}`;
  const ko = (x: { stemKo: string; branchKo: string }) => `${x.stemKo}${x.branchKo}`;
  const head = p.hour ? "태어난 해·달·날·시의 글자는" : "태어난 해·달·날의 글자는";
  const seq = [g(p.year), g(p.month), g(p.day), ...(p.hour ? [g(p.hour)] : [])].join(" · ");
  const tail = p.hour ? "" : " (태어난 시간은 몰라서 세 기둥만 봤어)";
  return `📜 근거: ${head} ${seq}이고, 태어난 날의 글자는 ${g(p.day)}(${ko(p.day)})이야.${tail}`;
}

/** 사주명식풀이 본문의 📜 근거 줄(여러 줄이어도)을 코드가 만든 한 줄로 바꾼다. 없으면 ✅ 앞(없으면 맨 끝)에 넣는다 */
export function replaceMyeongsikEvidence(markdown: string, chart: ChartFacts): string {
  const line = myeongsikEvidenceLine(chart);
  const lines = markdown.split("\n");
  const idxs = lines.map((l, i) => (/^\s*📜/.test(l) ? i : -1)).filter((i) => i >= 0);
  if (idxs.length) {
    const drop = new Set(idxs.slice(1));
    return lines.flatMap((l, i) => (i === idxs[0] ? [line] : drop.has(i) ? [] : [l])).join("\n");
  }
  const adv = lines.findIndex((l) => /^\s*✅/.test(l));
  const at = adv >= 0 ? adv : lines.length;
  return [...lines.slice(0, at), line, "", ...lines.slice(at)].join("\n");
}

const EVIDENCE_PREFIX = /^\s*📜\s*근거:\s*/;
const MAX_MERGED = 3;

export function mergeEvidenceLines(markdown: string): string {
  const lines = markdown.split("\n");
  const evidence = lines.filter((l) => /^\s*📜/.test(l));
  if (evidence.length <= 1) return markdown;
  const bodies = evidence
    .map((l) => l.replace(EVIDENCE_PREFIX, "").replace(/^\s*📜\s*/, "").trim().replace(/[.。]$/, ""))
    .filter(Boolean)
    .slice(0, MAX_MERGED);
  const merged = `📜 근거: ${bodies.join(". ")}.`;
  const rest = lines.filter((l) => !/^\s*📜/.test(l));
  // ✅ 한마디 줄 앞에 둔다(없으면 맨 끝)
  const advice = rest.findIndex((l) => /^\s*✅/.test(l));
  const at = advice >= 0 ? advice : rest.length;
  const out = [...rest.slice(0, at), merged, "", ...rest.slice(at)];
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}
